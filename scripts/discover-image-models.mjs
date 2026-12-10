import { readImageMetadata } from './authoring/openrouter-catalog.mjs';

try {
  if (process.argv.length > 3) throw new Error('Expected optional exact model ID');
  const report = await readImageMetadata({ model: process.argv[2], apiKey: process.env.OPENROUTER_API_KEY });
  console.log(JSON.stringify(report, null, 2));
} catch {
  console.error('Unable to read OpenRouter model metadata; check local key, model and connectivity.');
  process.exitCode = 1;
}
