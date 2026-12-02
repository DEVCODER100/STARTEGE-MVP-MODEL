"use client";

import { MotionConfig } from "framer-motion";

// Turns off movement in framer-motion for people who ask for reduced motion.
export function MotionPreference({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
