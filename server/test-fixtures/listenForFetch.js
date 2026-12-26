// fetch() refuses these ports, but some Windows setups hand them out when asked for any free port.
const FETCH_BLOCKED_PORTS = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566,
  6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
]);

export async function listenForFetch(app) {
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, "127.0.0.1", (error) => error ? reject(error) : resolve(listener));
  });
  if (!FETCH_BLOCKED_PORTS.has(server.address().port)) return server;
  await new Promise((resolve) => server.close(resolve));
  return listenForFetch(app);
}
