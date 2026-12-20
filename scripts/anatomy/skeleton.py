"""Build the matching anatomical skeleton with Blender. See README.md."""
from pathlib import Path
import sys
from zipfile import ZipFile

import bpy

# Use the same transform, OBJ handling and attribution as the anatomy model.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import CREDIT, make_mesh, parse_obj

# BodyParts3D 4.0 IDs (FJ prefix omitted). Each independent mesh gets its
# own detail budget so small features survive beside the larger bones.
PARTS = {
    "skull": (54000, [3199, 3200, 3263, 3265, 3269, 3272, 3273, 3274, 3281, 3287,
                       3309, 3369, 3371, 3375, 3378, 3379, 3380, 3386, 3392, 3394, 3395]),
    "jaw": (6700, [3201, 3289]),
    "teeth": (10000, range(1254, 1282)),
    "spine": (49000, [*range(3154, 3178), 3393]),
    "discs": (7000, range(3202, 3225)),
    "ribs": (43000, [3153, 3178, 3290, *range(3225, 3237), 3330, 3331, 3332,
                      3334, 3336, 3338, 3340, 3342, 3344, 3346, 3347, 3348]),
    "cartilage": (8000, [3239, 3242, 3245, 3248, 3251, 3254, 3255, *range(3333, 3346, 2)]),
    "shoulders": (17000, [3237, 3279, 3362, 3384]),
    "arms": (24500, [3262, 3277, 3286, 3349, 3368, 3391]),
    "hands": (26000, [3183, 3184, 3186, 3187, 3188, 3193, 3194, 3196, 3197, 3198,
                       3240, 3243, 3246, 3249, 3252, 3257, 3261, 3268, 3276, 3278,
                       3283, 3284, 3285, 3291, 3292, 3296, 3297, 3299, 3303, 3304,
                       3306, 3313, 3314, 3316, 3317, 3318, 3322, 3323, 3325, 3326,
                       3327, 3350, 3352, 3354, 3356, 3358, 3361, 3367, 3374, 3382,
                       3383, 3388, 3389, 3390]),
    "pelvis": (18500, [3152, 3288]),
    "legs": (35500, [3259, 3260, 3275, 3282, 3365, 3366, 3381, 3387]),
    "feet": (27000, [3179, 3180, 3181, 3182, 3185, 3189, 3190, 3191, 3192, 3195,
                      3241, 3244, 3247, 3250, 3253, 3256, 3258, 3264, 3266, 3267,
                      3270, 3271, 3280, 3293, 3294, 3295, 3298, 3300, 3301, 3302,
                      3305, 3307, 3308, 3310, 3311, 3312, 3315, 3319, 3320, 3321,
                      3324, 3328, 3329, 3351, 3353, 3355, 3357, 3359, 3360, 3364,
                      3370, 3372, 3373, 3376, 3377, 3385]),
}


def build_skeleton(source, supplements, target):
    window = bpy.context.window
    original = window.scene
    scene = bpy.data.scenes.new("PrepMatrix skeleton")
    scene["attribution"] = CREDIT
    scene["license"] = "https://creativecommons.org/licenses/by/4.0/"
    try:
        window.scene = scene
        with ZipFile(source) as archive:
            members = {Path(path).stem: path for path in archive.namelist()}
            for name, (budget, ids) in PARTS.items():
                verts, faces = [], []
                for number in ids:
                    key = f"FJ{number}"
                    data = (archive.read(members[key]) if key in members else
                            (supplements / f"{key}.obj").read_bytes())
                    parse_obj(data, verts, faces)
                obj = make_mesh(scene, name, (verts, faces), "eee5d5", budget)
                obj["part"] = name
                del obj["organ"]
                # Smooth the lower-resolution limb meshes, then reduce the
                # subdivided triangles back to the group's web budget.
                if len(obj.data.polygons) < budget / 2:
                    sub = obj.modifiers[0]
                    sub.levels = sub.render_levels = 1
                    faces_after = len(obj.data.polygons) * 6
                    dec = obj.modifiers.new("Limit limb triangles", "DECIMATE")
                    dec.ratio = min(1, budget / faces_after)
                    dec.use_collapse_triangulate = True
        target.parent.mkdir(parents=True, exist_ok=True)
        result = bpy.ops.export_scene.gltf(
            filepath=str(target), export_format="GLB", use_active_scene=True,
            export_apply=True, export_normals=False, export_extras=True,
            export_materials="NONE", export_animations=False, export_copyright=CREDIT,
        )
        if "FINISHED" not in result:
            raise RuntimeError("Skeleton export failed")
    finally:
        window.scene = original


if __name__ == "__main__":
    if not bpy.app.background:
        raise RuntimeError("Run with Blender in background mode")
    args = sys.argv[sys.argv.index("--") + 1:]
    build_skeleton(*(Path(arg).resolve() for arg in args))
