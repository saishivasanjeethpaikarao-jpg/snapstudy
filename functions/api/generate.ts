export const onRequest = async (): Promise<Response> => {
  return new Response(JSON.stringify({ status: "ok", echo: true }), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
};
