"use client";

import { useSyncExternalStore } from "react";

export type Specialty = "09.02.07" | "38.02.01";

/**
 * Выбранный профиль. Это НЕ авторизация: профиль хранится в браузере,
 * а backend получает только id через заголовок X-Profile-Id.
 */
export interface StoredProfile {
  role: "teacher" | "student";
  profileId: number;
  fullName: string;
  specialty: Specialty | null;
  groupId: number | null;
  groupName: string | null;
}

const STORAGE_KEY = "lms.profile";
const listeners = new Set<() => void>();

// Кэш по сырой строке: useSyncExternalStore требует стабильного снимка.
let cachedRaw: string | null | undefined;
let cachedProfile: StoredProfile | null = null;

export function readProfile(): StoredProfile | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw === cachedRaw) return cachedProfile;
  cachedRaw = raw;
  try {
    cachedProfile = raw ? (JSON.parse(raw) as StoredProfile) : null;
  } catch {
    cachedProfile = null;
  }
  return cachedProfile;
}

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function writeProfile(profile: StoredProfile): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  emit();
}

export function clearProfile(): void {
  window.localStorage.removeItem(STORAGE_KEY);
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = () => listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

const noopSubscribe = () => () => {};

/** Текущий профиль; на сервере и при гидрации возвращает null. */
export function useStoredProfile(): StoredProfile | null {
  return useSyncExternalStore(subscribe, readProfile, () => null);
}

/** true после гидрации на клиенте (нужно, чтобы не перенаправлять до чтения localStorage). */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}
