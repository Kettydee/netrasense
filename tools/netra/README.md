# Netra

Netra is NetraSense's own character. She is sculpted in code, so there is no
third-party model or licence involved.

1. `pip install numpy scipy scikit-image trimesh fast-simplification embreex`
2. `python netra.py 96` writes `netra_raw.glb`. The number is how many rays are
   used for the baked soft shadows; use 24 for a quick look. Colours are in the
   palette near the top of the file.
3. `npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer`
4. `node pack.mjs ../../public/models/netra.glb` compresses her for the site.

`src/components/three/personFigure.ts` loads her and gives her felt, skin and
hair materials, her walk and her blink.
