export function resolveFocusQueue(value, todos) {
  const open = new Map(todos.filter((todo) => !todo.completed).map((todo) => [todo.id, todo]));
  const ids = Array.isArray(value?.ids) ? [...new Set(value.ids)].filter((id) => open.has(id)) : [];
  return {
    ids,
    active: Boolean(ids.length && value?.active),
    done: ids.length && Number.isSafeInteger(value?.done) && value.done > 0 ? value.done : 0,
  };
}

export function insertFocusTask(ids, id, index = ids.length) {
  const next = ids.filter((item) => item !== id);
  next.splice(Math.max(0, index), 0, id);
  return next;
}

export function advanceFocusQueue(queue) {
  const ids = queue.ids.slice(1);
  return { ids, active: ids.length > 0, done: ids.length ? queue.done + 1 : 0 };
}
