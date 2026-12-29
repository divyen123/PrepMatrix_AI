import { parse } from "acorn";

// Both runtimes stream a compact, line-delimited record into their existing
// sandboxed stdout. Keep room for the program's own output in the 64 KiB pipe.
const marker = "\x1eLAB3D:";
const limits = { steps: 200, chars: 42000, names: 16, items: 24, text: 96 };

// Serialized into the isolated JavaScript worker. Read own data properties
// only, never invoke a getter or toJSON on a student's object to display it.
function makeRecorder(write, prefix, max) {
  const { Array, JSON, Number, Object, String } = globalThis;
  let count = 0, size = 0, capped = false, budget;
  function preview(value, depth = 0) {
    if (value === null || typeof value === "boolean") return value;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "function") return "[Function]";
    if (typeof value !== "object") {
      const text = String(value);
      return text.length > max.text ? text.slice(0, max.text) + "…" : text;
    }
    if (depth >= 2) return "…";
    const array = Array.isArray(value);
    const data = array ? [] : Object.create(null);
    let length = 0;
    for (const key in value) {
      if (!Object.hasOwn(value, key)) continue;
      if (length++ >= max.items || --budget < 0) break;
      if (array && (!/^(0|[1-9]\d*)$/.test(key) || +key >= max.items)) continue;
      const entry = Object.getOwnPropertyDescriptor(value, key);
      data[key.slice(0, 64)] = entry && "value" in entry ? preview(entry.value, depth + 1) : "[Getter]";
    }
    return data;
  }
  return (line, scope, bindings, result, final = false) => {
    if (final !== capped) return result;
    const vars = Object.create(null);
    budget = 96;
    for (const [name, get] of bindings) {
      try {
        const value = get();
        if (typeof value !== "function" && value !== undefined) vars[name] = preview(value);
      } catch { /* A lexical binding may still be uninitialized. */ }
    }
    const record = prefix + JSON.stringify([line, scope, vars]);
    if (!final && (++count >= max.steps || (size += record.length + 1) > max.chars)) {
      capped = true;
      write(prefix + "[]");
    } else write(record);
    return result;
  };
}

function bindingNames(pattern, names) {
  if (!pattern) return;
  if (pattern.type === "Identifier") names.push(pattern.name);
  if (pattern.type === "RestElement") bindingNames(pattern.argument, names);
  if (pattern.type === "AssignmentPattern") bindingNames(pattern.left, names);
  if (pattern.type === "ArrayPattern") for (const item of pattern.elements) bindingNames(item, names);
  if (pattern.type === "ObjectPattern") {
    for (const item of pattern.properties) bindingNames(item.value ?? item.argument, names);
  }
}

const loops = ["ForStatement", "ForInStatement", "ForOfStatement", "WhileStatement", "DoWhileStatement"];

function traceJavaScript(source) {
  const ast = parse(source, {
    ecmaVersion: "latest", locations: true, allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true,
  });
  let recorder = "__labCapture";
  while (source.includes(recorder)) recorder += "_";
  const edits = new Map();
  let size = source.length;
  const insert = (at, text) => {
    size += text.length;
    if (size > 248000) throw new Error("Use fewer lines or variables to fit this replay.");
    edits.set(at, (edits.get(at) || "") + text);
  };
  function step(scope, line, tail = ")") {
    const getters = scope.names.map(name => "[" + JSON.stringify(name) + ",()=>" + name + "]");
    return recorder + "(" + line + "," + JSON.stringify(scope.label) + ",[" + getters.join(",") + "]" + tail;
  }

  // The AST supplies statement boundaries and lexical scopes. Collection takes
  // place after the expression, returning its value unchanged (including tests,
  // early returns, await, destructuring and one-line branches).
  function visit(node, outer, parent, key) {
    const line = node.loc.start.line;
    const fn = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type);
    const loop = loops.includes(node.type);
    const names = [];
    if (fn) for (const param of node.params) bindingNames(param, names);
    if (node.type === "CatchClause") bindingNames(node.param, names);
    const declarations = Array.isArray(node.body) ? node.body : Array.isArray(node.consequent) ? node.consequent : [node.init, node.left];
    for (const decl of declarations) {
      if (decl?.type === "VariableDeclaration") for (const item of decl.declarations) bindingNames(item.id, names);
    }
    const scope = {
      label: fn ? node.id?.name ?? parent.id?.name ?? parent.key?.name ?? "callback" : outer.label,
      names: names.length ? [...new Set([...names, ...outer.names])].slice(0, limits.names) : outer.names,
    };
    const suffix = [];
    const wrap = expr => {
      insert(expr.start, step(scope, line, ",("));
      suffix.push(() => insert(expr.end, "))"));
    };
    const singleBody = node.type !== "BlockStatement" && (key === "body" && loops.includes(parent.type)
      || parent?.type === "IfStatement" && (key === "consequent" || key === "alternate"));
    if (singleBody) {
      insert(node.start, "{");
      suffix.push(() => insert(node.end, "}"));
    }
    if (key === "body" && ["ForOfStatement", "ForInStatement", "ForStatement"].includes(parent?.type) && !parent.test) {
      insert(node.type === "BlockStatement" ? node.start + 1 : node.start, step(outer, parent.loc.start.line) + ";");
    }
    if ((loop || node.type === "IfStatement") && node.test) wrap(node.test);
    if (node.type === "SwitchStatement") wrap(node.discriminant);
    if (fn && node.expression) wrap(node.body);
    if (["ReturnStatement", "ThrowStatement", "ContinueStatement", "BreakStatement"].includes(node.type)) {
      if (node.argument) wrap(node.argument);
      else insert(node.start, step(scope, line) + ";");
    }
    if ((node.type === "ExpressionStatement" && !node.directive) ||
        (node.type === "VariableDeclaration" && key !== "init" && key !== "left")) {
      suffix.push(() => insert(node.end, ";" + step(scope, line) + ";"));
    }
    for (const [field, value] of Object.entries(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type) visit(child, scope, node, field);
      } else if (value?.type) visit(value, scope, node, field);
    }
    for (const apply of suffix.reverse()) apply();
    return scope;
  }
  const root = visit(ast, { label: "main", names: [] });
  const header = "const " + recorder + "=(" + makeRecorder.toString().replace(/\r?\n/g, " ") +
    ")(console.log," + JSON.stringify(marker) + "," + JSON.stringify(limits) + ");\n";
  let code = header, previous = 0;
  for (const [at, edit] of [...edits].sort(([a], [b]) => a - b)) {
    code += source.slice(previous, at) + edit;
    previous = at;
  }
  return code + source.slice(previous) + "\n;" + step(root, ast.body.at(-1)?.loc.start.line ?? 1, ",undefined,true);");
}

// Python's line event runs just before the next line. Keep one previous line
// per call frame so a recursive call cannot overwrite the caller's location.
const pythonHeader = `def __lab_setup__():
    import json, math, sys
    from builtins import bool, dict, enumerate, Exception, float, int, len, list, str, tuple, type
    target = sys._getframe(1)
    write = sys.stdout.write
    prefix = __PREFIX__
    limits = __LIMITS__
    pending = {}
    count = size = budget = 0
    capped = False
    def preview(value, depth=0):
        nonlocal budget
        kind = type(value)
        if value is None or kind is bool:
            return value
        if kind is int:
            if value.bit_length() > 256: return "[large integer]"
            return value if value.bit_length() <= 53 else str(value)
        if kind is float:
            return value if math.isfinite(value) else str(value)
        if kind is str:
            return value if len(value) <= limits["text"] else value[:limits["text"]] + "…"
        if depth >= 2: return "…"
        if kind in (list, tuple):
            values = []
            for item in value[:limits["items"]]:
                budget -= 1
                if budget < 0: break
                values.append(preview(item, depth + 1))
            return values
        if kind is dict:
            values = {}
            for i, (key, item) in enumerate(value.items()):
                budget -= 1
                if budget < 0 or i >= limits["items"]: break
                if type(key) in (str, int, bool, float):
                    values[str(key)[:64]] = preview(item, depth + 1)
            return values
        return "…"
    def trace(frame, event, arg):
        nonlocal count, size, budget, capped
        if frame.f_code.co_filename != target.f_code.co_filename:
            return None
        if capped and (event != "return" or frame is not target):
            return None
        if event not in ("line", "return"):
            return trace
        line = pending.pop(frame, 0)
        if event == "line":
            pending[frame] = frame.f_lineno - __OFFSET__
        if capped: line = frame.f_lineno - __OFFSET__
        if line > 0:
            values = {}
            budget = 96
            for namespace in (frame.f_locals, frame.f_globals):
                for name, value in namespace.items():
                    if len(values) >= limits["names"]: break
                    if type(name) is not str or name.startswith("__") or not name.isidentifier() or name in values:
                        continue
                    if value is not None and type(value) not in (str, int, float, bool, list, tuple, dict): continue
                    try: values[name[:64]] = preview(value)
                    except Exception: continue
                if frame.f_locals is frame.f_globals: break
            label = "main" if frame is target else frame.f_code.co_name
            message = prefix + json.dumps([line, label[:64], values], separators=(",", ":")) + "\\n"
            size += len(message)
            count += 1
            if not capped and (count >= limits["steps"] or size > limits["chars"]):
                capped = True
                target.f_trace_lines = False
                write(prefix + "[]\\n")
                if frame is target and event == "return": write(message)
            else:
                write(message)
        return trace
    sys.settrace(trace)
    target.f_trace = trace
__lab_setup__()
del __lab_setup__
`.replace("__PREFIX__", JSON.stringify(marker)).replace("__LIMITS__", JSON.stringify(limits));
const offset = pythonHeader.split("\n").length - 1;

export function traceProgram(source, language) {
  if (typeof source !== "string" || !source.trim()) throw new Error("Add some code to visualize.");
  if (source.length > 64000) throw new Error("Use a shorter program for the visualizer.");
  if (language === "python") return pythonHeader.replaceAll("__OFFSET__", String(offset)) + source;
  if (language === "javascript") return traceJavaScript(source);
  throw new Error("Choose Python or JavaScript for this visualizer.");
}

// As with any worker output, validate before rendering it. Never merge keys
// from an untrusted program into an app object or recursively walk deep data.
function safeValue(value, depth = 0) {
  if (value === null || typeof value === "boolean" || Number.isFinite(value)) return value;
  if (typeof value === "string") return value.slice(0, limits.text + 1);
  if (depth > 2 || typeof value !== "object") return "…";
  if (Array.isArray(value)) return value.slice(0, limits.items).map(item => safeValue(item, depth + 1));
  const fields = Object.entries(value).slice(0, depth === 0 ? limits.names : limits.items);
  return Object.fromEntries(fields
    .filter(([name]) => name.length <= 64 && !["__proto__", "constructor", "prototype"].includes(name))
    .map(([name, item]) => [name, safeValue(item, depth + 1)]));
}

function failureMessage(result, language) {
  if (result?.status === "success") return "";
  const error = result?.stderr || "Execution stopped. Check your program and try again.";
  if (language === "python") {
    // Strip the runtime's prelude from tracebacks and recover editor lines.
    const start = error.indexOf('File "<code-matrix>", line ');
    return error.slice(Math.max(start, 0)).split(/\n\s+at /, 1)[0].replace(/File "<code-matrix>", line (\d+)/g,
      (_, n) => "Line " + Math.max(1, Number(n) - offset)).trim();
  }
  // The standard CodeMatrix worker wraps JavaScript in an async function.
  // Its strict prologue and the recorder add one source line each.
  const anon = error.match(/<anonymous>:(\d+):\d+/);
  const script = error.match(/script\.js:(\d+):\d+/);
  const line = anon ? Number(anon[1]) - 4 : script ? Number(script[1]) - 1 : null;
  return (line == null ? "" : "Line " + Math.max(1, line) + " · ") + error.split(/\n\s+at /, 1)[0].trim();
}

export function readCodeTrace(result, language) {
  const stdout = typeof result?.stdout === "string" ? result.stdout.slice(0, 65536) : "";
  const frames = [];
  let output = "", cursor = 0, truncated = stdout.endsWith("\n[truncated]");
  while (cursor < stdout.length) {
    const pos = stdout.indexOf(marker, cursor);
    if (pos === -1) {
      output += stdout.slice(cursor);
      break;
    }
    output += stdout.slice(cursor, pos);
    const end = stdout.indexOf("\n", pos);
    if (end === -1) {
      truncated = true;
      break;
    }
    cursor = end + 1;
    let record;
    try { record = JSON.parse(stdout.slice(pos + marker.length, end)); } catch { /* Ignore invalid records. */ }
    if (frames.length >= limits.steps || !Array.isArray(record) || record.length !== 3) {
      truncated = true;
      continue;
    }
    const [line, scope, variables] = record;
    if (!Number.isSafeInteger(line) || line < 1 || line > 64000 || typeof scope !== "string" ||
        !variables || typeof variables !== "object" || Array.isArray(variables)) {
      truncated = true;
      continue;
    }
    frames.push({ line, scope: scope.slice(0, 64), variables: safeValue(variables), output });
  }
  if (result?.status === "success" && result.stderr) output += result.stderr;
  if (frames.length) frames.at(-1).output = output;
  return { frames, output, error: failureMessage(result, language), truncated };
}
