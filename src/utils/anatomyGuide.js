const air = 0x60ddff, warm = 0xffbc52, blood = 0xff5260, mint = 0x5df5bb, violet = 0xc29bfd;

// Each callout tracks an anatomical point even when the student orbits.
export const motionGuide = {
  heart: {
    colors: [[0x42bbff, "Oxygen-poor"], [blood, "Oxygen-rich"], [0xffdf8d, "Valve"]],
    pins: [["Tricuspid valve", 2,24,24], ["Pulmonary valve", 27,65,33], ["Mitral valve", 33,30,-4], ["Aortic valve", 19,55,9]],
  },
  brain: {
    colors: [[warm, "Nerve signals"], [mint, "Feedback"]],
    pins: [["Visual cortex", 34,349,-100], ["Motor cortex", 40,412,-26], ["Cerebellum", 28,316,-74]],
  },
  thyroid: {
    colors: [[air, "TSH"], [warm, "T4 and T3"]],
    pins: [["Thyroid lobe", 16,201,0], ["Hormone release", -17,190,0], ["Less TSH", -18,224,-1]],
  },
  trachea: {
    colors: [[air, "Air"], [warm, "Dust"], [mint, "Mucus"]],
    pins: [["Airway", 0,154,-12], ["Mucus layer", 7,131,-16], ["Cilia", 8,163,-12]],
  },
  lungs: {
    colors: [[air, "Air in / O₂"], [warm, "Air out / CO₂"]],
    pins: [["Diaphragm", -70,-62,-31], ["Gas exchange", 80,30,-4], ["Air out", 0,160,-16]],
  },
  esophagus: {
    colors: [[warm, "Food"], [mint, "Muscle ring"]],
    pins: [["Upper sphincter", 0,194,-16], ["Muscle wave", 1,73,-38], ["Lower sphincter", 16,-64,8]],
  },
  stomach: {
    colors: [[warm, "Food"], [mint, "Digestive juices"]],
    pins: [["Upper stomach", 60,-58,22], ["Mixing", 50,-107,48], ["Pylorus", -20,-128,43]],
  },
  liver: {
    colors: [[warm, "Glucose"], [mint, "Glycogen"]],
    pins: [["Portal vein", -16,-98,28], ["Glycogen stores", -70,-71,25], ["Hepatic vein", -32,-56,-10]],
  },
  gallbladder: {
    colors: [[mint, "Bile"], [air, "Water"]],
    pins: [["Cystic duct", -27,-104,23], ["Gallbladder wall", -54,-124,51], ["Bile duct", -30,-146,3]],
  },
  pancreas: {
    colors: [[mint, "Enzymes"], [warm, "Food"]],
    pins: [["Pancreatic cells", 30,-130,9], ["Main duct", -2,-144,25], ["Duodenum", -51,-164,15]],
  },
  spleen: {
    colors: [[blood, "Red cells"], [violet, "Immune cells"]],
    pins: [["Splenic artery", 54,-112,0], ["Red pulp", 86,-108,-8], ["White pulp", 85,-94,-21]],
  },
  "small-intestine": {
    colors: [[warm, "Food"], [mint, "Digestive juices"], [air, "Nutrients"]],
    pins: [["Duodenum", -50,-152,17], ["Intestinal wall", 53,-229,38], ["Ileum", -61,-286,21]],
  },
  "large-intestine": {
    colors: [[warm, "Contents"], [air, "Water"]],
    pins: [["Cecum", -84,-278,19], ["Colon wall", 5,-142,62], ["Rectum", 1,-380,-62]],
  },
  kidneys: {
    colors: [[blood, "Blood"], [air, "Reabsorbed fluid"], [warm, "Filtrate / urine"]],
    pins: [["Filtration", 68,-148,-20], ["Tubule", -65,-186,-11], ["Ureter", 30,-265,6]],
  },
  bladder: {
    colors: [[warm, "Urine"], [mint, "Stretch signal"]],
    pins: [["Ureter", 24,-371,-31], ["Bladder wall", -30,-376,-14], ["Urethra", 0,-409,-30]],
  },
};
