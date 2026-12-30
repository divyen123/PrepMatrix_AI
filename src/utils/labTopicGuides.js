import { searchGuides, sortingGuides } from "./labArrayGuides.js";
import { cpuGuides } from "./labCpuGuides.js";

export const topicGuides = {
  stack: {
    heading: "Last in, first out",
    concept: "A stack stores items in layers. The last item added comes out first (LIFO). Push adds to the top, pop removes the top item and peek reads it. Each takes constant time when there’s space.",
    example: "A warehouse crane can lift only the top pallet. To reach a buried order, it needs somewhere to put the pallets above it.",
    title: "Loading a freight tower",
    steps: ["Pallet 12 goes in first. It sits at the bottom.", "Push 29. It covers 12 and becomes the new top.",
      "Push 7. The crane can now reach only pallet 7.", "Pop 7. Pallet 29 is back on top and 12 is still underneath."],
    quiz: ["After loading 12, 29 and 7, which two pallets must move before you can reach 12?", ["29, then 7", "7, then 29"], 1,
      "Every new pallet covers the previous top. Lift the two most recent arrivals in reverse order."],
  },
  queue: {
    heading: "First in, first out",
    concept: "A queue stores items in arrival order. The first item in is the first one out (FIFO). Enqueue adds an item at the rear. Dequeue removes the item at the front.",
    example: "At baggage claim, the oldest bag leaves first. To give a delayed bag another turn, remove it from the front and add it at the rear. This is a rotation.",
    title: "Baggage transfer",
    steps: ["Bag 18 arrived first. Bag 43 joined behind it.", "Enqueue 27 at the rear. The front stays at 18.",
      "Bag 18’s flight is delayed. Dequeue 18 and enqueue it again at the rear.", "Deliver 43. Bag 27 is now first in line."],
    quiz: ["The belt holds 18, 43 and 27. Which bag is first after one rotation?", ["43", "27"], 0,
      "Only 18 moves to the rear. The other two keep their relative order."],
  },
  linked: {
    heading: "Follow the next pointer",
    concept: "A linked list stores data in nodes. Each node has a pointer called next that tells you where to go. Start at the first node, the head. A linear list ends at null. A circular list links back to the head.",
    example: "Imagine a metro line where each stop points to the next one. To add a stop, link it to its destination before redirecting the incoming train.",
    title: "Building a circular metro",
    steps: ["The line runs from 12 to 24 to 51, then ends at null. Stop 39 is detached.",
      "Set 39.next to 51. This prepares the new stop’s exit.", "Change 24.next to 39. Now every stop is reachable.",
      "Set 51.next to 12 to close the ring. Four hops from the head complete one lap."],
    quiz: ["Which pointer turns the repaired line into a circle?", ["51 → 12", "51 → 24"], 0,
      "The last node must point to the head. Returning to 24 would leave 12 outside the cycle."],
  },
  networks: {
    heading: "Find the cheapest path",
    concept: "A network connects devices so they can exchange data. Routers forward small pieces of data called packets. In the diagram, routers are nodes and cables are edges. Add the cable costs to compare routes.",
    example: "A dispatch center sends an alert to a hospital. Each cable adds a delay. A route with more stops can still deliver the alert sooner.",
    title: "Dispatch A to hospital D",
    steps: ["Start at A with cost 0. The dashed A–D link is down.", "From A, B costs 2 and C costs 6. Dijkstra’s algorithm checks the cheapest unvisited router, B, first.",
      "Via B, the cost to C drops to 2 + 1 = 3. Reaching D through B alone costs 2 + 5 = 7.", "Use A → B → C → D. The total is 2 + 1 + 2 = 5."],
    quiz: ["How much does A → B → C → D save compared with A → B → D?", ["2 units", "3 units"], 0,
      "The two paths cost 5 and 7. Subtract the smaller cost from the larger one."],
  },
  sorting: {
    intro: "Sorting puts items in a chosen order, such as lowest to highest. Each algorithm uses a different rule to decide what moves next.",
    methods: sortingGuides, classic: "bubble",
  },
  search: {
    intro: "Searching means finding a target value or confirming it’s missing. A match gives its position, called an index. The first index is 0.",
    methods: searchGuides, classic: "binary",
  },
  cpu: {
    intro: "One CPU core runs one task, or job, at a time in this lab. The scheduler decides which waiting job runs next and for how long.",
    methods: cpuGuides, classic: "sjf",
  },
};
