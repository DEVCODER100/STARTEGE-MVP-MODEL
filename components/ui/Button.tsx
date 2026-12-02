"use client";

import { ButtonHTMLAttributes } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
}

export default function Button({ variant = "primary", className = "", children, ...props }: ButtonProps) {
  const base = "px-4 py-2 rounded font-medium text-sm transition-colors";
  const variants = {
    primary: "bg-accent text-ink hover:bg-accent-hover",
    secondary: "bg-bg-surface text-text-primary border hover:bg-bg-soft",
    ghost: "text-text-secondary hover:text-text-primary",
  };

  return (
    <button className={`${base} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
}
