import { array } from "./array.js";
import { graph } from "./graph.js";
import { hashTable } from "./hashTable.js";
import { heap } from "./heap.js";
import { linkedList } from "./linkedList.js";
import { queue } from "./queue.js";
import { searching } from "./searching.js";
import { searchTree } from "./searchTree.js";
import { sorting } from "./sorting.js";
import { stack } from "./stack.js";

export const LIVE_MODELS = Object.fromEntries(
  [stack, queue, linkedList, array, searching, sorting, searchTree, heap, hashTable, graph].map((model) => [model.id, model]),
);
