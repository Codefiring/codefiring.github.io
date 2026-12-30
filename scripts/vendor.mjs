import { copyFileSync } from 'node:fs';
for (const [source,target] of [
 ['node_modules/marked/lib/marked.esm.js','assets/marked.js'],
 ['node_modules/marked/LICENSE','assets/marked.LICENSE.md'],
 ['node_modules/dompurify/dist/purify.min.js','assets/purify.min.js'],
 ['node_modules/dompurify/LICENSE','assets/dompurify.LICENSE']
]) copyFileSync(source,target);
