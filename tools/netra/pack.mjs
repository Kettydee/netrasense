import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { quantize, reorder, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const d = await io.read("netra_raw.glb");
await d.transform(
  weld(),
  reorder({ encoder: MeshoptEncoder, target: "size" }),
  quantize({
    pattern: /^(NORMAL|COLOR|WEIGHTS|JOINTS)/,
    quantizeNormal: 8,
    quantizeColor: 8,
    quantizeWeight: 8,
  }),
);
d.createExtension(EXTMeshoptCompression)
  .setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(process.argv[2], d);
