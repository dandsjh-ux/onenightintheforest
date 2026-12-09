// Generates every narration clip for both year groups with OpenRouter's free HeyGen Turbo voice.
// Reads data/lines.json, writes audio/<level>/<id>.mp3 (questions are q_<id>). Skips clips that exist.
// Usage: node src/gen-narration.mjs [level] [id]      (needs OPENROUTER_API_KEY)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const key = process.env.OPENROUTER_API_KEY;
if (!key) throw new Error('OPENROUTER_API_KEY not set');
const [onlyLevel, onlyId] = process.argv.slice(2);
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'lines.json'), 'utf8'));

const jobs = [];
for (const [lv, L] of Object.entries(data.levels)) {
  if (onlyLevel && lv !== onlyLevel) continue;
  const out = path.join(ROOT, 'audio', lv);
  fs.mkdirSync(out, { recursive: true });
  const all = Object.entries(L.lines).map(([id, l]) => [id, l.t]).concat(L.questions.map(q => ['q_' + q.id, q.say]));
  for (const [id, text] of all) {
    if (onlyId && id !== onlyId) continue;
    const file = path.join(out, id + '.mp3');
    if (fs.existsSync(file) && !onlyId) continue;
    jobs.push({ lv, id, text, voice: L.voice, filter: L.filter, file });
  }
}
console.log(jobs.length, 'clips to make');

async function one(j) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const r = await fetch('https://openrouter.ai/api/v1/audio/speech', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'heygen/heygen-voice-1-turbo:free', input: j.text, voice: j.voice, response_format: 'pcm' })
      });
      if (!r.ok) {
        console.log('retry', j.lv, j.id, r.status, (await r.text()).slice(0, 160));
        await new Promise(ok => setTimeout(ok, 5000 * (attempt + 1)));
        continue;
      }
      const raw = j.file.replace(/\.mp3$/, '.pcm');
      fs.writeFileSync(raw, Buffer.from(await r.arrayBuffer()));
      // trim leading/trailing silence a little, slow slightly for ESL listeners
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', '44100', '-ac', '1', '-i', raw,
        '-filter:a', j.filter + ',silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,apad=pad_dur=0.15',
        '-ar', '24000', '-ac', '1', '-b:a', '48k', j.file]);
      fs.unlinkSync(raw);
      console.log('ok', j.lv, j.id);
      return;
    } catch (e) {
      console.log('error', j.lv, j.id, e.message);
      await new Promise(ok => setTimeout(ok, 4000));
    }
  }
  console.log('FAILED', j.lv, j.id);
}
const queue = [...jobs];
await Promise.all([0, 1, 2, 3].map(async () => { while (queue.length) await one(queue.shift()); }));
console.log('done');
