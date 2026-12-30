import {
  HeartPulse,
  Sparkles,
  Smile,
  ShieldCheck,
  Stethoscope,
  AlignCenter,
  ScanFace,
  CircleHelp,
  CircleDot,
} from "lucide-react";

export const services = [
  {
    name: "General Checkup",
    description: "A starting point for discussing your oral health and next steps.",
    icon: Stethoscope,
  },
  {
    name: "General Dentistry",
    description: "Dental consultations for common oral health concerns.",
    icon: HeartPulse,
  },
  {
    name: "Teeth Cleaning",
    description: "A professional cleaning visit and guidance for daily oral care.",
    icon: Sparkles,
  },
  {
    name: "Cosmetic Dentistry",
    description: "Discuss options related to the appearance of your smile.",
    icon: Smile,
  },
  {
    name: "Root Canal Treatment",
    description: "A consultation to assess symptoms and discuss suitable treatment.",
    icon: CircleDot,
  },
  {
    name: "Dental Implants",
    description: "Discuss whether implant treatment may be suitable for you.",
    icon: CircleHelp,
  },
  {
    name: "Orthodontics",
    description: "Talk through teeth alignment and bite-related concerns.",
    icon: AlignCenter,
  },
  {
    name: "Braces",
    description: "Explore braces as one possible approach to teeth alignment.",
    icon: AlignCenter,
  },
  {
    name: "Teeth Whitening",
    description: "Ask about professional whitening options and suitability.",
    icon: Sparkles,
  },
  {
    name: "Tooth Extraction",
    description: "A dentist can assess the tooth and explain appropriate options.",
    icon: ScanFace,
  },
  {
    name: "Other",
    description: "Choose this option if you are unsure which service to request.",
    icon: ShieldCheck,
  },
];
