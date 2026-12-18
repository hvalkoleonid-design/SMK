// Проверка готовности фронтенда. Состояние БД проверяет backend: GET /api/v1/health.
export const dynamic = "force-static";

export function GET() {
  return Response.json({
    status: "ok",
    mode: process.env.NEXT_PUBLIC_STANDALONE === "1" ? "standalone" : "server",
  });
}
