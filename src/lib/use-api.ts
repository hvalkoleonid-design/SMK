"use client";

import { useCallback, useEffect, useState, type DependencyList } from "react";
import { errorMessage } from "@/lib/api";

export interface ApiState<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

interface Snapshot<T> {
  key: string | null;
  data: T | undefined;
  error: string | null;
}

/**
 * Загрузка данных с состояниями загрузки, ошибки и повтора.
 * Перезагрузка происходит при изменении deps или при вызове reload().
 * Предыдущие данные остаются видимыми, пока грузятся новые.
 */
export function useApi<T>(load: () => Promise<T>, deps: DependencyList): ApiState<T> {
  const [version, setVersion] = useState(0);
  const key = JSON.stringify([...deps, version]);
  const [snapshot, setSnapshot] = useState<Snapshot<T>>({ key: null, data: undefined, error: null });

  useEffect(() => {
    let active = true;
    load()
      .then((result) => {
        if (active) setSnapshot({ key, data: result, error: null });
      })
      .catch((err: unknown) => {
        if (active) setSnapshot({ key, data: undefined, error: errorMessage(err) });
      });
    return () => {
      active = false;
    };
    // load намеренно не в зависимостях: запрос перезапускается только при смене key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return {
    data: snapshot.data,
    error: snapshot.error,
    loading: snapshot.key !== key,
    reload,
  };
}
