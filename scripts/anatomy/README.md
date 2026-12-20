# Human anatomy model

The app loads `src/assets/anatomy/human.glb` on demand. Students do not need Blender. The mesh groups match the lesson IDs in `src/utils/anatomyOrgans.js`. The viewer draws the selected organ over the rest of the model to expose deep structures. The thyroid is a schematic surface created in `thyroid.py`.

The skeleton view loads `skeleton.glb` and the heart lesson loads `chambers.glb`. All three models share an origin, scale and orientation. The browser animates the models using `src/components/anatomyMotion.js` and `src/components/anatomyHeart.js`. Their waypoints and the callouts in `src/utils/anatomyGuide.js` use millimeters in the exported Y-up frame. Review these points whenever changing the geometry. The lessons use simplified motion and enlarged markers to make individual processes visible.

## Attribution

[BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html), © The Database Center for Life Science licensed under [CC Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).

The [LSDB Archive](https://dbarchive.biosciencedbc.jp/update_histories/180) confirms the applicable license. The imported meshes were grouped, recolored, reduced or smoothed and converted from millimeters to meters. The model includes selected organs of the head and torso and a head-to-foot skeleton for introductory teaching. It omits smaller structures and does not represent an individual patient.

## Rebuild with Blender 5.3

Place these inputs in a single source directory. Keep the first archive zipped. For the other archives, extract the listed OBJ files to the top level of the directory.

| BodyParts3D archive | Required files |
| --- | --- |
| [4.0 PART-OF](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/partof_BP3D_4.0_obj_99.zip) | `partof_BP3D_4.0_obj_99.zip` |
| [4.0 IS-A](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_BP3D_4.0_obj_99.zip) | FJ1793, FJ1794, FJ1837–FJ1840, FJ2428, FJ2561, plus FJ1254–FJ1281, FJ3266, FJ3270, FJ3372, FJ3376 for the skeleton |
| [3.0, 99% reduction](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/20110915/BodyParts3D_3.0_obj_99.zip) | FMA7333, FMA7337, FMA7383, FMA7370, FMA7371 |
| [3.0, 95% reduction](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/20110915/BodyParts3D_3.0_obj_95.zip) | FMA7197, FMA7206, FMA7207, FMA7208, FMA14542, FMA14543nsn, FMA14544 |

Run this in Blender's Python console or via Blender MCP, substituting the local paths. The build creates a temporary scene, writes the GLB, and restores the original scene. To keep an editable Blender file, pass a separate output path for the optional third argument.

```python
import runpy, sys
from pathlib import Path
root = Path("/path/to/repository")
source = Path("/path/to/source")
scripts = root / "scripts/anatomy"
sys.path.insert(0, str(scripts))
try:
    build = runpy.run_path(str(scripts / "build.py"))["build"]
    build(source, root / "src/assets/anatomy/human.glb")
finally:
    sys.path.remove(str(scripts))
```

From the repository root, run the following commands to rebuild the internal heart surfaces and skeleton. Substitute the same source directory as above.

```sh
python scripts/anatomy/chambers.py /path/to/source/partof_BP3D_4.0_obj_99.zip
blender --background --factory-startup --python-exit-code 1 --python scripts/anatomy/skeleton.py -- /path/to/source/partof_BP3D_4.0_obj_99.zip /path/to/source src/assets/anatomy/skeleton.glb
node --test src/utils/anatomyOrgans.test.js
```
