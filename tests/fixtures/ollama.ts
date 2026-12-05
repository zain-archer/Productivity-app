// Protocol fixture ONLY for automated browser tests. Never packaged or used by production.
import http from 'node:http';
const models = new Set(['qwen2.5:1.5b']);
const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/api/tags') {
    res.end(JSON.stringify({ models: [...models].map((name) => ({ name })) }));
    return;
  }
  let data = '';
  for await (const chunk of req) {
    data += String(chunk);
    if (data.length > 100000) {
      res.writeHead(413).end();
      return;
    }
  }
  try {
    const body = JSON.parse(data) as {
      model: string;
      messages: { role: string; content: string }[];
    };
    res.setHeader('Content-Type', 'application/x-ndjson');
    if (req.url === '/api/pull') {
      let step = 0;
      const timer = setInterval(() => {
        step++;
        res.write(
          JSON.stringify({
            status: step < 4 ? 'downloading' : 'success',
            completed: step * 25,
            total: 100,
          }) + '\n',
        );
        if (step >= 4) {
          models.add(body.model);
          clearInterval(timer);
          res.end();
        }
      }, 120);
      res.on('close', () => clearInterval(timer));
      return;
    }
    if (req.url === '/api/chat') {
      if (!models.has(body.model)) {
        res.writeHead(404).end();
        return;
      }
      const slow = body.messages.at(-1)?.content.includes('slow protocol fixture');
      const markdown = body.messages.at(-1)?.content.includes('markdown fixture');
      const chunks = markdown
        ? [
            '## A clear answer\n\n- One useful idea\n- Another idea\n\n```js\nconst answer = 42;\n```\n\nاردو میں خوش آمدید۔\n\n<script>window.fixtureUnsafe=true</script>\n![remote](https://example.invalid/pixel.png)',
          ]
        : slow
          ? Array.from({ length: 40 }, () => 'A slow fixture chunk. ')
          : ['Protocol fixture reply. ', 'Take one small step, ', 'then reflect.'];
      let index = 0;
      const timer = setInterval(
        () => {
          if (index < chunks.length)
            res.write(
              JSON.stringify({
                message: { role: 'assistant', content: chunks[index++] },
                done: false,
              }) + '\n',
            );
          else {
            res.write(
              JSON.stringify({ message: { role: 'assistant', content: '' }, done: true }) + '\n',
            );
            clearInterval(timer);
            res.end();
          }
        },
        slow ? 120 : 80,
      );
      res.on('close', () => clearInterval(timer));
      return;
    }
    res.writeHead(404).end();
  } catch {
    res.writeHead(400).end(JSON.stringify({ error: 'Invalid fixture request' }));
  }
});
server.listen(11535, '127.0.0.1', () => console.log('Isolated Ollama protocol fixture on 11535'));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
