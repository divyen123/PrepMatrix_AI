export const brainRegions = [
  {
    id: "frontal", name: "Frontal lobe", color: "#f59d82", focus: "Planning & voluntary movement",
    description: "Behind your forehead, networks weigh choices and plan actions. The motor cortex near the back of this lobe helps start voluntary movements.",
    example: "You decide to pick up a cup. Areas in the frontal lobe help organize the reach and send commands to move your arm.",
    question: "Which lobe helps plan a reach and initiate voluntary movement?",
  },
  {
    id: "parietal", name: "Parietal lobe", color: "#64d8cb", focus: "Touch & position",
    description: "Near the top of the head, this lobe combines touch and body position with other sensory information to help locate objects in space.",
    example: "As you lift the cup, you can feel where the handle presses against your fingers, even with your eyes closed.",
    question: "Which lobe helps map where the handle touches your fingers?",
  },
  {
    id: "temporal", name: "Temporal lobe", color: "#e5b562", focus: "Sound & memory",
    description: "Beside the ears, the temporal lobes help process sound. Structures deep within them, including the hippocampus, support learning and memory.",
    example: "You recognize a familiar voice across the table. Processing the sound draws on temporal networks.",
    question: "Which lobe lies near the ear and helps process the sound of a voice?",
  },
  {
    id: "occipital", name: "Occipital lobe", color: "#ad9cf6", focus: "Visual processing",
    description: "The visual cortex at the back of the brain processes information arriving from the eyes. Other regions help interpret what you see.",
    example: "As you look at the cup, visual areas process the edges that outline its rim.",
    question: "Which lobe contains the primary visual cortex?",
  },
  {
    id: "cerebellum", name: "Cerebellum", color: "#71aff6", focus: "Coordination & balance",
    description: "Below the back of the cerebrum, the cerebellum helps adjust the timing and accuracy of movement using sensory feedback.",
    example: "The cup is heavier than expected. As you lift it, your movement becomes smoother as your nervous system adjusts.",
    question: "Which structure below the cerebrum helps fine-tune your movement and balance?",
  },
  {
    id: "brainstem", name: "Brainstem", color: "#e08bb7", focus: "Vital functions & relay",
    description: "The midbrain, pons and medulla link the brain with the spinal cord. Networks here help regulate breathing and heart rate.",
    example: "Even while you concentrate on lifting the cup, networks in your brainstem help maintain your breathing rhythm.",
    question: "Which structure connects to the spinal cord and helps regulate breathing?",
  },
];

export const brainSource = {
  label: "Johns Hopkins Medicine",
  url: "https://www.hopkinsmedicine.org/health/conditions-and-diseases/anatomy-of-the-brain",
};

export const slides = [
  {
    id: "blood", name: "Blood smear",
    source: { label: "American Society of Hematology", url: "https://www.hematology.org/resources/patients/blood-basics" },
    parts: [
      { id: "red", name: "Red blood cell", color: "#f48a91", focus: "Oxygen transport",
        description: "Hemoglobin inside each red blood cell binds oxygen. The thin center of the disc gives the cell a pale middle in this view.",
        example: "Find a pink disc and look at its pale center. A mature human red blood cell has no nucleus.",
        question: "Which disc-shaped cell carries oxygen using hemoglobin?" },
      { id: "white", name: "Neutrophil", color: "#b29aff", focus: "Immune defense",
        description: "This white blood cell has a lobed nucleus. Neutrophils help defend the body by engulfing microbes.",
        example: "Find the larger cell with dark purple lobes joined by narrow strands. These lobes belong to one nucleus.",
        question: "Which immune cell has a lobed nucleus in this slide?" },
      { id: "platelet", name: "Platelet", color: "#e795e6", focus: "Clot formation",
        description: "Platelets are small cell fragments. They stick to an injured vessel and help form a plug that limits bleeding.",
        example: "Look for a cluster of tiny purple fragments between the much larger pink discs.",
        question: "Which tiny fragments help form a plug at an injury?" },
    ],
  },
  {
    id: "airway", name: "Airway lining",
    source: { label: "OpenStax · Epithelial tissue", url: "https://openstax.org/books/anatomy-and-physiology-2e/pages/4-2-epithelial-tissue" },
    parts: [
      { id: "cilia", name: "Cilia", color: "#6dd6d1", focus: "Moving mucus",
        description: "These fine projections beat together to move mucus and trapped particles along the airways toward the throat.",
        example: "Trace the hairlike fringe along the edge facing the air. This is the apical surface.",
        question: "Which projections beat to move mucus toward the throat?" },
      { id: "nucleus", name: "Nucleus", color: "#ae9ffb", focus: "Genetic instructions",
        description: "A nucleus stores most of the cell’s DNA. In this airway lining, the nuclei sit at different heights, making one layer look like several.",
        example: "Look for dark ovals at different heights inside the cells.",
        question: "Which dark oval contains most of the cell’s DNA?" },
      { id: "base", name: "Basement membrane", color: "#f288b6", focus: "Structural support",
        description: "This thin sheet helps anchor the epithelium to underlying tissue. It lies on the side opposite the cilia.",
        example: "Find the continuous pink line beneath the tall cells.",
        question: "Which sheet anchors the lining to the tissue underneath?" },
    ],
  },
  {
    id: "muscle", name: "Skeletal muscle",
    source: { label: "OpenStax · Skeletal muscle", url: "https://openstax.org/books/anatomy-and-physiology-2e/pages/10-2-skeletal-muscle" },
    parts: [
      { id: "fiber", name: "Muscle fiber", color: "#f2919e", focus: "Contraction",
        description: "A skeletal muscle fiber is one elongated cell. Its contractile structures generate force along its length.",
        example: "Follow a long pink fiber across the field. Neighboring fibers lie parallel to it.",
        question: "Which long cell produces force along its length?" },
      { id: "bands", name: "Striations", color: "#dfaaf8", focus: "Repeating pattern",
        description: "The regular arrangement of actin and myosin filaments in repeating units called sarcomeres creates alternating light and dark bands.",
        example: "Increase magnification and compare several evenly spaced crosswise stripes.",
        question: "Which alternating bands reveal the repeating arrangement of muscle filaments?" },
      { id: "nucleus", name: "Peripheral nucleus", color: "#a9a5ff", focus: "Cell maintenance",
        description: "A skeletal muscle fiber has many nuclei. They lie near the cell surface and support production of proteins for the fiber.",
        example: "Look for a dark oval just inside the edge of a long fiber.",
        question: "Which oval structure lies near the edge of a skeletal muscle fiber?" },
    ],
  },
];

export function studyPrompt(part, context) {
  const concept = [part.description, part.example, ...(part.steps || []), part.simulator].filter(Boolean).join(" ");
  return "For anatomy education only, explain " + part.name + " in the " + context +
    " lab to a beginner. Use these lesson facts as context. " + concept +
    " In under 100 words, explain how structure supports function, give a familiar example and ask one prediction question. Use plain text. Avoid personal medical advice, diagnosis or treatment.";
}

export function shuffled(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
