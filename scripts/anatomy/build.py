"""Build the interactive model in a temporary Blender scene. See README.md."""
from pathlib import Path
from zipfile import ZipFile
import bpy
import bmesh

CREDIT = "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International"
# Each key before the underscore is the selection shared by all its surfaces.
# Integer IDs are FJ elements. FMA IDs identify older, intact surfaces.
PARTS = {
    "skin": ("78caff", 36000, [2810]),
    "brain": ("e6a494", 57000, [
        1732, 1733, *range(1744, 1750), 1758, 1769, 1770, 1775, 1781, *range(1783, 1793),
        1793, 1794, 1797, 1798, 1800, 1801, 1806, 1817, 1822, 1830, 1831, *range(1833, 1843),
    ]),
    "trachea": ("c6c1aa", 5000, [2541]),
    "esophagus": ("cc7c73", 2600, [2563]),
    "heart": ("b73b42", 28000, [2428, 2438, 2439]),
    "heart_vessels": ("9f3444", 13000, [
        3413, 3411, 3645, 2966, 2631, 2633, 2637, 2649, 2671, 2692, 2693, 2715, 2723, 2737,
    ]),
    "lungs": ("d78688", 26500, ["FMA7333", "FMA7383", "FMA7337", "FMA7370", "FMA7371"]),
    "lungs_bronchi": ("e1c5ad", 14000, [*range(2441, 2460), 2539]),
    "liver": ("923e42", 15500, ["FMA7197"]),
    "liver_portal": ("82485c", 5200, [1853, 2404, 2405, 2415, 2416]),
    "stomach": ("f19180", 7500, [2564]),
    "gallbladder": ("67934d", 3600, [2817]),
    "gallbladder_ducts": ("91af60", 2300, [3079, 3080]),
    "pancreas": ("eeb775", 6500, [1895]),
    "pancreas_duct": ("ffc688", 2400, [1896]),
    "spleen": ("93415f", 4000, [2561]),
    "spleen_artery": ("bd4552", 2400, [2562]),
    "kidneys": ("aa4146", 6200, [3145, 3147]),
    "kidneys_arteries": ("be4856", 2600, [2038, 2046]),
    "kidneys_ureters": ("e5b991", 3000, [3144, 3146]),
    "small-intestine": ("eea188", 30500, ["FMA7206", "FMA7207", "FMA7208"]),
    "large-intestine": ("cb7777", 25500, ["FMA14542", "FMA14543nsn", "FMA14544"]),
    "bladder": ("e1a274", 3000, [3149]),
    "thyroid": ("ae5665", 4000, []),
}


def parse_obj(data, vertices, faces):
    start = len(vertices) - 1
    for line in data.splitlines():
        if line.startswith(b"v "):
            vertices.append(tuple(map(float, line.split()[1:4])))
        elif line.startswith(b"f "):
            faces.append(tuple(start + int(cell.split(b"/")[0]) for cell in line.split()[1:]))


def make_mesh(scene, name, data, color, budget):
    verts, faces = data
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.001)
    for v in bm.verts:
        v.co.y += 110
        v.co.z -= 1190
        v.co *= .001
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    mesh.shade_smooth()
    obj = bpy.data.objects.new(name, mesh)
    obj["organ"] = name.partition("_")[0]
    obj["part"] = name
    scene.collection.objects.link(obj)
    if len(mesh.polygons) < budget / 2:
        sub = obj.modifiers.new("Smooth surface", "SUBSURF")
        sub.levels = 2 if len(mesh.polygons) < budget / 6 else 1
        sub.render_levels = sub.levels
    if len(mesh.polygons) > budget:
        dec = obj.modifiers.new("Web detail", "DECIMATE")
        dec.ratio = budget / len(mesh.polygons)
        dec.use_collapse_triangulate = True
    mat = bpy.data.materials.new("Anatomy " + name)
    mat.use_nodes = True
    rgb = [((int(color[i:i+2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (0, 2, 4)]
    mat.diffuse_color = (*rgb, 1)
    surface = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    surface.inputs["Base Color"].default_value = mat.diffuse_color
    surface.inputs["Roughness"].default_value = .54
    mesh.materials.append(mat)
    if name == "skin":
        obj.display_type = "WIRE"
    return obj


def build(source, target, blend=None):
    scene = bpy.data.scenes.new("PrepMatrix • Anatomy")
    scene["attribution"] = CREDIT
    scene["license"] = "https://creativecommons.org/licenses/by/4.0/"
    window = bpy.context.window
    original = window.scene
    try:
        window.scene = scene
        with ZipFile(source / "partof_BP3D_4.0_obj_99.zip") as archive:
            members = {Path(path).stem: path for path in archive.namelist()}
            for name, (color, budget, ids) in PARTS.items():
                verts, faces = [], []
                if name == "thyroid" and not ids:
                    from thyroid import thyroid
                    verts, faces = thyroid()
                for key in ids:
                    file = "FJ" + str(key) if isinstance(key, int) else key
                    content = archive.read(members[file]) if file in members else (source / (file + ".obj")).read_bytes()
                    parse_obj(content, verts, faces)
                make_mesh(scene, name, (verts, faces), color, budget)
        bpy.context.view_layer.update()
        if blend:
            bpy.data.libraries.write(str(blend), {scene}, fake_user=True, compress=True)
        target.parent.mkdir(parents=True, exist_ok=True)
        result = bpy.ops.export_scene.gltf(
            filepath=str(target), export_format="GLB", use_active_scene=True,
            export_apply=True, export_normals=False, export_extras=True,
            export_animations=False, export_copyright=CREDIT,
        )
        if "FINISHED" not in result:
            raise RuntimeError("GLB export failed")
    finally:
        window.scene = original
        # Touch only data owned by this build, never the user's other scenes.
        created = list(scene.objects)
        meshes = [obj.data for obj in created]
        materials = [mesh.materials[0] for mesh in meshes if mesh.materials]
        bpy.data.scenes.remove(scene)
        for obj in created:
            bpy.data.objects.remove(obj)
        for mesh in meshes:
            bpy.data.meshes.remove(mesh)
        for material in materials:
            bpy.data.materials.remove(material)
