export type VoiceGender = "female" | "male";

export interface VoiceProfile {
  gender: VoiceGender;
  displayName: string;
  tagline: string;
  geminiVoice: string;  // Gemini 3.8 TTS / Gemini Live 1 prebuilt voice
  orpheusVoice: string; // Groq Orpheus English fallback
  browserHints: string[];
}

export interface LanguageVoicePack {
  code: string;         // Unique pack id
  label: string;        // Clean user-facing language label
  nativeLabel: string;  // Native script preview
  bcp47: string;        // BCP-47 language code for TTS & Live API
  speechRecLang: string; // Browser SpeechRecognition locale
  replyRule: string;    // Clear reply instruction for voice mode
  female: VoiceProfile;
  male: VoiceProfile;
}

export const VOICE_LANGUAGES: LanguageVoicePack[] = [
  {
    code: "en-IN",
    label: "English (India)",
    nativeLabel: "English · IN",
    bcp47: "en-IN",
    speechRecLang: "en-IN",
    replyRule: "Respond naturally in clear Indian English.",
    female: {
      gender: "female",
      displayName: "Aria",
      tagline: "Warm & Expressive",
      geminiVoice: "Aoede",
      orpheusVoice: "autumn",
      browserHints: ["heera", "neerja", "aria", "samantha", "female", "google uk english female"],
    },
    male: {
      gender: "male",
      displayName: "Kabir",
      tagline: "Calm & Deep",
      geminiVoice: "Charon",
      orpheusVoice: "daniel",
      browserHints: ["ravi", "prabhat", "daniel", "guy", "male", "google uk english male"],
    },
  },
  {
    code: "en-US",
    label: "English (US)",
    nativeLabel: "English · US",
    bcp47: "en-US",
    speechRecLang: "en-US",
    replyRule: "Respond naturally in clear English.",
    female: {
      gender: "female",
      displayName: "Nova",
      tagline: "Bright & Natural",
      geminiVoice: "Zephyr",
      orpheusVoice: "hannah",
      browserHints: ["jenny", "aria", "samantha", "ava", "google us english", "female"],
    },
    male: {
      gender: "male",
      displayName: "Atlas",
      tagline: "Smooth & Crisp",
      geminiVoice: "Algieba",
      orpheusVoice: "troy",
      browserHints: ["guy", "andrew", "daniel", "alex", "male"],
    },
  },
  {
    code: "hi-IN",
    label: "Hindi",
    nativeLabel: "हिन्दी",
    bcp47: "hi-IN",
    speechRecLang: "hi-IN",
    replyRule: "Respond naturally in fluent Hindi (Devanagari script).",
    female: {
      gender: "female",
      displayName: "Meera",
      tagline: "Warm & Melodic",
      geminiVoice: "Sulafat",
      orpheusVoice: "autumn",
      browserHints: ["swara", "kalpana", "google हिन्दी", "hindi", "female"],
    },
    male: {
      gender: "male",
      displayName: "Aarav",
      tagline: "Deep & Clear",
      geminiVoice: "Charon",
      orpheusVoice: "daniel",
      browserHints: ["madhur", "hemant", "hindi", "male"],
    },
  },
  {
    code: "hinglish",
    label: "Hinglish",
    nativeLabel: "Hindi + English",
    bcp47: "en-IN",
    speechRecLang: "en-IN",
    replyRule: "Respond naturally in friendly conversational Hinglish (everyday mix of Hindi and English).",
    female: {
      gender: "female",
      displayName: "Diya",
      tagline: "Friendly & Lively",
      geminiVoice: "Aoede",
      orpheusVoice: "autumn",
      browserHints: ["neerja", "swara", "aria", "female"],
    },
    male: {
      gender: "male",
      displayName: "Rohan",
      tagline: "Natural & Sharp",
      geminiVoice: "Puck",
      orpheusVoice: "austin",
      browserHints: ["prabhat", "madhur", "daniel", "male"],
    },
  },
  {
    code: "gu-IN",
    label: "Gujarati",
    nativeLabel: "ગુજરાતી",
    bcp47: "gu-IN",
    speechRecLang: "gu-IN",
    replyRule: "Respond naturally in fluent Gujarati.",
    female: {
      gender: "female",
      displayName: "Kavya",
      tagline: "Warm & Graceful",
      geminiVoice: "Sulafat",
      orpheusVoice: "autumn",
      browserHints: ["dhwani", "gujarati", "female"],
    },
    male: {
      gender: "male",
      displayName: "Dev",
      tagline: "Calm & Clear",
      geminiVoice: "Charon",
      orpheusVoice: "daniel",
      browserHints: ["niranjan", "gujarati", "male"],
    },
  },
  {
    code: "mr-IN",
    label: "Marathi",
    nativeLabel: "मराठी",
    bcp47: "mr-IN",
    speechRecLang: "mr-IN",
    replyRule: "Respond naturally in fluent Marathi.",
    female: {
      gender: "female",
      displayName: "Ananya",
      tagline: "Clear & Warm",
      geminiVoice: "Aoede",
      orpheusVoice: "autumn",
      browserHints: ["aarohi", "marathi", "female"],
    },
    male: {
      gender: "male",
      displayName: "Siddharth",
      tagline: "Steady & Crisp",
      geminiVoice: "Orus",
      orpheusVoice: "daniel",
      browserHints: ["manohar", "marathi", "male"],
    },
  },
  {
    code: "ta-IN",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    bcp47: "ta-IN",
    speechRecLang: "ta-IN",
    replyRule: "Respond naturally in fluent Tamil.",
    female: {
      gender: "female",
      displayName: "Priya",
      tagline: "Bright & Clear",
      geminiVoice: "Zephyr",
      orpheusVoice: "autumn",
      browserHints: ["pallavi", "tamil", "female"],
    },
    male: {
      gender: "male",
      displayName: "Karthik",
      tagline: "Deep & Calm",
      geminiVoice: "Charon",
      orpheusVoice: "daniel",
      browserHints: ["valluvar", "tamil", "male"],
    },
  },
  {
    code: "te-IN",
    label: "Telugu",
    nativeLabel: "తెలుగు",
    bcp47: "te-IN",
    speechRecLang: "te-IN",
    replyRule: "Respond naturally in fluent Telugu.",
    female: {
      gender: "female",
      displayName: "Nitya",
      tagline: "Warm & Smooth",
      geminiVoice: "Sulafat",
      orpheusVoice: "autumn",
      browserHints: ["shruti", "telugu", "female"],
    },
    male: {
      gender: "male",
      displayName: "Arjun",
      tagline: "Smooth & Steady",
      geminiVoice: "Algieba",
      orpheusVoice: "daniel",
      browserHints: ["mohan", "telugu", "male"],
    },
  },
  {
    code: "bn-IN",
    label: "Bengali",
    nativeLabel: "বাংলা",
    bcp47: "bn-BD",
    speechRecLang: "bn-IN",
    replyRule: "Respond naturally in fluent Bengali.",
    female: {
      gender: "female",
      displayName: "Riya",
      tagline: "Melodic & Soft",
      geminiVoice: "Aoede",
      orpheusVoice: "autumn",
      browserHints: ["tanishaa", "nabanita", "bengali", "female"],
    },
    male: {
      gender: "male",
      displayName: "Vikram",
      tagline: "Calm & Clear",
      geminiVoice: "Charon",
      orpheusVoice: "daniel",
      browserHints: ["bashkar", "pradeep", "bengali", "male"],
    },
  },
  {
    code: "pa-IN",
    label: "Punjabi",
    nativeLabel: "ਪੰਜਾਬੀ",
    bcp47: "pa-IN",
    speechRecLang: "pa-IN",
    replyRule: "Respond naturally in fluent Punjabi.",
    female: {
      gender: "female",
      displayName: "Simran",
      tagline: "Youthful & Warm",
      geminiVoice: "Leda",
      orpheusVoice: "autumn",
      browserHints: ["punjabi", "female"],
    },
    male: {
      gender: "male",
      displayName: "Harsh",
      tagline: "Confident & Clear",
      geminiVoice: "Orus",
      orpheusVoice: "troy",
      browserHints: ["punjabi", "male"],
    },
  },
  {
    code: "ur-IN",
    label: "Urdu",
    nativeLabel: "اردو",
    bcp47: "ur-PK",
    speechRecLang: "ur-IN",
    replyRule: "Respond naturally in fluent, polite Urdu.",
    female: {
      gender: "female",
      displayName: "Zoya",
      tagline: "Warm & Poised",
      geminiVoice: "Sulafat",
      orpheusVoice: "autumn",
      browserHints: ["uzma", "gul", "urdu", "female"],
    },
    male: {
      gender: "male",
      displayName: "Zain",
      tagline: "Deep & Smooth",
      geminiVoice: "Charon",
      orpheusVoice: "daniel",
      browserHints: ["asad", "salman", "urdu", "male"],
    },
  },
  {
    code: "es-US",
    label: "Spanish",
    nativeLabel: "Español",
    bcp47: "es-US",
    speechRecLang: "es-ES",
    replyRule: "Respond naturally in fluent Spanish.",
    female: {
      gender: "female",
      displayName: "Sofia",
      tagline: "Warm & Fluid",
      geminiVoice: "Aoede",
      orpheusVoice: "autumn",
      browserHints: ["elvira", "paloma", "monica", "paulina", "spanish", "female"],
    },
    male: {
      gender: "male",
      displayName: "Mateo",
      tagline: "Smooth & Natural",
      geminiVoice: "Algieba",
      orpheusVoice: "daniel",
      browserHints: ["alvaro", "jorge", "alonso", "spanish", "male"],
    },
  },
  {
    code: "fr-FR",
    label: "French",
    nativeLabel: "Français",
    bcp47: "fr-FR",
    speechRecLang: "fr-FR",
    replyRule: "Respond naturally in fluent French.",
    female: {
      gender: "female",
      displayName: "Camille",
      tagline: "Light & Expressive",
      geminiVoice: "Leda",
      orpheusVoice: "hannah",
      browserHints: ["denise", "amelie", "julie", "french", "female"],
    },
    male: {
      gender: "male",
      displayName: "Lucas",
      tagline: "Calm & Clear",
      geminiVoice: "Charon",
      orpheusVoice: "daniel",
      browserHints: ["henri", "thomas", "french", "male"],
    },
  },
  {
    code: "de-DE",
    label: "German",
    nativeLabel: "Deutsch",
    bcp47: "de-DE",
    speechRecLang: "de-DE",
    replyRule: "Respond naturally in fluent German.",
    female: {
      gender: "female",
      displayName: "Clara",
      tagline: "Bright & Precise",
      geminiVoice: "Zephyr",
      orpheusVoice: "hannah",
      browserHints: ["katja", "amala", "anna", "german", "female"],
    },
    male: {
      gender: "male",
      displayName: "Jonas",
      tagline: "Crisp & Grounded",
      geminiVoice: "Orus",
      orpheusVoice: "troy",
      browserHints: ["conrad", "killian", "stefan", "german", "male"],
    },
  },
  {
    code: "ar-EG",
    label: "Arabic",
    nativeLabel: "العربية",
    bcp47: "ar-EG",
    speechRecLang: "ar-SA",
    replyRule: "Respond naturally in fluent Arabic.",
    female: {
      gender: "female",
      displayName: "Layla",
      tagline: "Warm & Clear",
      geminiVoice: "Sulafat",
      orpheusVoice: "autumn",
      browserHints: ["salma", "zariyah", "arabic", "female"],
    },
    male: {
      gender: "male",
      displayName: "Omar",
      tagline: "Deep & Calm",
      geminiVoice: "Charon",
      orpheusVoice: "daniel",
      browserHints: ["shakir", "hamed", "arabic", "male"],
    },
  },
  {
    code: "ja-JP",
    label: "Japanese",
    nativeLabel: "日本語",
    bcp47: "ja-JP",
    speechRecLang: "ja-JP",
    replyRule: "Respond naturally in polite, fluent Japanese.",
    female: {
      gender: "female",
      displayName: "Yuki",
      tagline: "Clear & Gentle",
      geminiVoice: "Leda",
      orpheusVoice: "hannah",
      browserHints: ["nanami", "kyoko", "haruka", "japanese", "female"],
    },
    male: {
      gender: "male",
      displayName: "Kenji",
      tagline: "Smooth & Calm",
      geminiVoice: "Algieba",
      orpheusVoice: "daniel",
      browserHints: ["keita", "otoya", "ichiro", "japanese", "male"],
    },
  },
  {
    code: "ko-KR",
    label: "Korean",
    nativeLabel: "한국어",
    bcp47: "ko-KR",
    speechRecLang: "ko-KR",
    replyRule: "Respond naturally in fluent Korean.",
    female: {
      gender: "female",
      displayName: "Minji",
      tagline: "Bright & Warm",
      geminiVoice: "Zephyr",
      orpheusVoice: "hannah",
      browserHints: ["sunhi", "yuna", "korean", "female"],
    },
    male: {
      gender: "male",
      displayName: "Joon",
      tagline: "Calm & Clear",
      geminiVoice: "Charon",
      orpheusVoice: "daniel",
      browserHints: ["injoon", "korean", "male"],
    },
  },
  {
    code: "pt-BR",
    label: "Portuguese",
    nativeLabel: "Português",
    bcp47: "pt-BR",
    speechRecLang: "pt-BR",
    replyRule: "Respond naturally in fluent Portuguese.",
    female: {
      gender: "female",
      displayName: "Luna",
      tagline: "Warm & Expressive",
      geminiVoice: "Aoede",
      orpheusVoice: "autumn",
      browserHints: ["francisca", "luciana", "portuguese", "female"],
    },
    male: {
      gender: "male",
      displayName: "Rafael",
      tagline: "Smooth & Friendly",
      geminiVoice: "Algieba",
      orpheusVoice: "daniel",
      browserHints: ["antonio", "felipe", "portuguese", "male"],
    },
  },
];

export function getLanguagePack(code: string): LanguageVoicePack {
  return VOICE_LANGUAGES.find((l) => l.code === code) || VOICE_LANGUAGES[0];
}

export function getVoiceProfile(langCode: string, gender: VoiceGender): {
  lang: LanguageVoicePack;
  profile: VoiceProfile;
} {
  const lang = getLanguagePack(langCode);
  return { lang, profile: gender === "male" ? lang.male : lang.female };
}

export function pickBrowserVoiceForProfile(
  lang: LanguageVoicePack,
  profile: VoiceProfile
): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return null;

  const baseLang = lang.bcp47.split("-")[0].toLowerCase();
  const sameLang = voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang));
  const pool = sameLang.length > 0 ? sameLang : voices;

  // 1. Prefer natural/neural voice matching explicit gender/name hints
  for (const hint of profile.browserHints) {
    const exact = pool.find((v) => v.name.toLowerCase().includes(hint));
    if (exact) return exact;
  }

  // 2. Prefer any neural/natural voice in the target language
  const neural = pool.find((v) => /natural|neural|online|google/i.test(v.name));
  if (neural) return neural;

  return pool[0] || voices[0] || null;
}
