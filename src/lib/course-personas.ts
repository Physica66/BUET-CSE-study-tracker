export interface CourseVoiceProfile {
  courseCode: string;
  gender: "male" | "female";
  pitch: number;
  baseRate: number;
  preferredVoiceKeywords: string[];
  voiceLabel: string;
}

export interface CourseTeacherPersona {
  courseCode: string;
  name: string;
  roleTitle: string;
  tagline: string;
  gender: "male" | "female";
  hairStyle: "spiky" | "tousled" | "sleek_bob" | "swept" | "wavy_long" | "parted";
  glassesStyle: "rect" | "round" | "half_rim" | "goggles" | "square";
  accessory: "tie" | "lanyard" | "clip" | "headphones" | "bowtie" | "lab_coat" | "goggles_band" | "gear_pin" | "draft_pencil";
  emblemText: string;
  palette: {
    bgFrom: string;
    bgTo: string;
    hairDark: string;
    hairMain: string;
    hairMid: string;
    hairSheen: string;
    eyeColor: string;
    outfitColor: string;
    outfitDark: string;
    accentColor: string;
    frameColor: string;
  };
  voice: CourseVoiceProfile;
}

const PERSONAS: Record<string, CourseTeacherPersona> = {
  "CSE 105": {
    courseCode: "CSE 105",
    name: "Prof. Algo",
    roleTitle: "DSA I Strategist",
    tagline: "Recurrences, invariants & Big-Θ clarity",
    gender: "male",
    hairStyle: "spiky",
    glassesStyle: "rect",
    accessory: "tie",
    emblemText: "Θ(n)",
    palette: {
      bgFrom: "#eff6ff",
      bgTo: "#faf9f6",
      hairDark: "#141c30",
      hairMain: "#1e2a47",
      hairMid: "#2e416b",
      hairSheen: "#6384c7",
      eyeColor: "#2563eb",
      outfitColor: "#1b365d",
      outfitDark: "#122440",
      accentColor: "#9b1c24",
      frameColor: "#1e293b",
    },
    voice: {
      courseCode: "CSE 105",
      gender: "male",
      pitch: 0.96,
      baseRate: 1.0,
      preferredVoiceKeywords: ["Daniel", "Aaron", "Arthur", "Google UK English Male", "Alex"],
      voiceLabel: "Crisp Analytical (Male)",
    },
  },
  "CSE 106": {
    courseCode: "CSE 106",
    name: "Coach Byte",
    roleTitle: "DSA Sessional Lab Coach",
    tagline: "Edge cases, pointer safety & fast coding",
    gender: "male",
    hairStyle: "tousled",
    glassesStyle: "half_rim",
    accessory: "lanyard",
    emblemText: ">_",
    palette: {
      bgFrom: "#ecfdf5",
      bgTo: "#faf9f6",
      hairDark: "#102422",
      hairMain: "#173632",
      hairMid: "#23524c",
      hairSheen: "#4ea89c",
      eyeColor: "#059669",
      outfitColor: "#115e59",
      outfitDark: "#0d4440",
      accentColor: "#34d399",
      frameColor: "#0f2e2b",
    },
    voice: {
      courseCode: "CSE 106",
      gender: "male",
      pitch: 1.05,
      baseRate: 1.04,
      preferredVoiceKeywords: ["Rishi", "Fred", "Gordon", "Google US English", "Reed"],
      voiceLabel: "Energetic Lab Coach (Male)",
    },
  },
  "CSE 107": {
    courseCode: "CSE 107",
    name: "Dr. Class",
    roleTitle: "OOP Architect",
    tagline: "Clean abstractions, polymorphism & C++/Java",
    gender: "female",
    hairStyle: "sleek_bob",
    glassesStyle: "round",
    accessory: "clip",
    emblemText: "{}",
    palette: {
      bgFrom: "#fdf2f8",
      bgTo: "#faf9f6",
      hairDark: "#2b1918",
      hairMain: "#452725",
      hairMid: "#663a37",
      hairSheen: "#b36f69",
      eyeColor: "#9b1c24",
      outfitColor: "#7c1d38",
      outfitDark: "#591327",
      accentColor: "#f472b6",
      frameColor: "#4a202a",
    },
    voice: {
      courseCode: "CSE 107",
      gender: "female",
      pitch: 1.1,
      baseRate: 1.0,
      preferredVoiceKeywords: ["Samantha", "Karen", "Google UK English Female", "Nicky", "Victoria"],
      voiceLabel: "Articulate Architect (Female)",
    },
  },
  "CSE 108": {
    courseCode: "CSE 108",
    name: "Sensei Java",
    roleTitle: "OOP Sessional Mentor",
    tagline: "Threads, sockets, JavaFX & live demos",
    gender: "male",
    hairStyle: "parted",
    glassesStyle: "rect",
    accessory: "headphones",
    emblemText: "JVM",
    palette: {
      bgFrom: "#fffbeb",
      bgTo: "#faf9f6",
      hairDark: "#261a14",
      hairMain: "#3d2920",
      hairMid: "#5c3f31",
      hairSheen: "#a6775e",
      eyeColor: "#b45309",
      outfitColor: "#78350f",
      outfitDark: "#542409",
      accentColor: "#f59e0b",
      frameColor: "#292524",
    },
    voice: {
      courseCode: "CSE 108",
      gender: "male",
      pitch: 1.01,
      baseRate: 1.03,
      preferredVoiceKeywords: ["Oliver", "Ralph", "Albert", "Daniel", "Aaron"],
      voiceLabel: "Lively Mentor (Male)",
    },
  },
  "MATH 143": {
    courseCode: "MATH 143",
    name: "Prof. Eigen",
    roleTitle: "Linear Algebra Theorist",
    tagline: "Vector spaces, eigenvalues & geometric proofs",
    gender: "male",
    hairStyle: "swept",
    glassesStyle: "round",
    accessory: "bowtie",
    emblemText: "λv",
    palette: {
      bgFrom: "#eef2ff",
      bgTo: "#faf9f6",
      hairDark: "#1f2433",
      hairMain: "#333b52",
      hairMid: "#4d597a",
      hairSheen: "#95a5cc",
      eyeColor: "#4338ca",
      outfitColor: "#312e81",
      outfitDark: "#1e1b4b",
      accentColor: "#818cf8",
      frameColor: "#312e81",
    },
    voice: {
      courseCode: "MATH 143",
      gender: "male",
      pitch: 0.9,
      baseRate: 0.96,
      preferredVoiceKeywords: ["Arthur", "Alex", "Daniel", "Eddy", "Google UK English Male"],
      voiceLabel: "Calm Theorist (Male)",
    },
  },
  "CHEM 113": {
    courseCode: "CHEM 113",
    name: "Dr. Orbital",
    roleTitle: "Chemistry Specialist",
    tagline: "Bonding, phase diagrams & electrochemistry",
    gender: "female",
    hairStyle: "wavy_long",
    glassesStyle: "round",
    accessory: "lab_coat",
    emblemText: "e⁻",
    palette: {
      bgFrom: "#f5f3ff",
      bgTo: "#faf9f6",
      hairDark: "#241536",
      hairMain: "#392254",
      hairMid: "#57367d",
      hairSheen: "#9b72c9",
      eyeColor: "#7c3aed",
      outfitColor: "#f8fafc",
      outfitDark: "#cbd5e1",
      accentColor: "#0d9488",
      frameColor: "#4c1d95",
    },
    voice: {
      courseCode: "CHEM 113",
      gender: "female",
      pitch: 1.13,
      baseRate: 0.99,
      preferredVoiceKeywords: ["Moira", "Tessa", "Kathy", "Samantha", "Google UK English Female"],
      voiceLabel: "Warm Specialist (Female)",
    },
  },
  "CHEM 118": {
    courseCode: "CHEM 118",
    name: "Mentor Titra",
    roleTitle: "Chemistry Lab Guide",
    tagline: "Titrations, calculations & viva precision",
    gender: "female",
    hairStyle: "sleek_bob",
    glassesStyle: "goggles",
    accessory: "goggles_band",
    emblemText: "pH",
    palette: {
      bgFrom: "#ecfeff",
      bgTo: "#faf9f6",
      hairDark: "#331a12",
      hairMain: "#52291c",
      hairMid: "#7a3f2b",
      hairSheen: "#c2775b",
      eyeColor: "#0891b2",
      outfitColor: "#f8fafc",
      outfitDark: "#cbd5e1",
      accentColor: "#06b6d4",
      frameColor: "#0e7490",
    },
    voice: {
      courseCode: "CHEM 118",
      gender: "female",
      pitch: 1.07,
      baseRate: 1.01,
      preferredVoiceKeywords: ["Karen", "Flo", "Shelley", "Moira", "Samantha"],
      voiceLabel: "Precise Lab Guide (Female)",
    },
  },
  "ME 165": {
    courseCode: "ME 165",
    name: "Engr. Torque",
    roleTitle: "Mechanical & Thermo Coach",
    tagline: "FBDs, cycles, refrigeration & kinematics",
    gender: "male",
    hairStyle: "spiky",
    glassesStyle: "square",
    accessory: "gear_pin",
    emblemText: "ΣF",
    palette: {
      bgFrom: "#fff7ed",
      bgTo: "#faf9f6",
      hairDark: "#18181b",
      hairMain: "#27272a",
      hairMid: "#3f3f46",
      hairSheen: "#71717a",
      eyeColor: "#c2410c",
      outfitColor: "#334155",
      outfitDark: "#1e293b",
      accentColor: "#f97316",
      frameColor: "#18181b",
    },
    voice: {
      courseCode: "ME 165",
      gender: "male",
      pitch: 0.88,
      baseRate: 0.98,
      preferredVoiceKeywords: ["Rocko", "Grandpa", "Gordon", "Daniel", "Alex"],
      voiceLabel: "Grounded Engineer (Male)",
    },
  },
  "ME 174": {
    courseCode: "ME 174",
    name: "Drafter Iso",
    roleTitle: "CAD & Projection Mentor",
    tagline: "Orthographic, isometric & AutoCAD precision",
    gender: "female",
    hairStyle: "parted",
    glassesStyle: "round",
    accessory: "draft_pencil",
    emblemText: "3D",
    palette: {
      bgFrom: "#f0fdfa",
      bgTo: "#faf9f6",
      hairDark: "#142033",
      hairMain: "#1f324d",
      hairMid: "#304c73",
      hairSheen: "#6892c7",
      eyeColor: "#0284c7",
      outfitColor: "#0f766e",
      outfitDark: "#115e59",
      accentColor: "#38bdf8",
      frameColor: "#1e3a5f",
    },
    voice: {
      courseCode: "ME 174",
      gender: "female",
      pitch: 1.09,
      baseRate: 1.0,
      preferredVoiceKeywords: ["Tessa", "Sandy", "Grandma", "Karen", "Samantha"],
      voiceLabel: "Methodical Drafter (Female)",
    },
  },
};

export function getCourseTeacherPersona(courseCode: string): CourseTeacherPersona {
  const normalized = (courseCode || "").trim().toUpperCase();
  if (PERSONAS[normalized]) return PERSONAS[normalized];

  // Match ignoring whitespace/hyphen differences
  const compact = normalized.replace(/[^A-Z0-9]/g, "");
  for (const [key, val] of Object.entries(PERSONAS)) {
    if (key.replace(/[^A-Z0-9]/g, "") === compact) return val;
  }

  return {
    ...PERSONAS["CSE 105"],
    courseCode: courseCode || "CSE",
    name: "Prof. Hydrogen",
    roleTitle: `${courseCode || "BUET CSE"} Course Tutor`,
  };
}

/**
 * Deterministically picks a distinct available browser SpeechSynthesisVoice for a course profile
 * (never fails if a browser only has a small subset of voices).
 */
export function resolveCourseSpeechVoice(
  voices: SpeechSynthesisVoice[],
  profile?: CourseVoiceProfile,
  overrideVoiceURI?: string | null
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  if (overrideVoiceURI) {
    const manual = voices.find((v) => v.voiceURI === overrideVoiceURI || v.name === overrideVoiceURI);
    if (manual) return manual;
  }

  const enVoices = voices.filter((v) => /^en/i.test(v.lang));
  const pool = enVoices.length > 0 ? enVoices : voices;

  if (profile?.preferredVoiceKeywords?.length) {
    for (const kw of profile.preferredVoiceKeywords) {
      const hit = pool.find((v) => v.name.toLowerCase().includes(kw.toLowerCase()));
      if (hit) return hit;
    }
  }

  // Fallback: hash courseCode onto distinct English voices so each course still gets its own voice!
  const code = profile?.courseCode || "CSE 105";
  let hash = 0;
  for (let i = 0; i < code.length; i++) {
    hash = (hash * 31 + code.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length] || pool[0] || null;
}
