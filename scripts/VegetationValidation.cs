using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using EZEnvironment;
using Importer = EZEnvironment.Editor.EZEnvironmentImporter;

// Copy into Assets/Editor in an isolated Unity validation project, beside
// a sibling directory named pack containing a compact vegetation scene pack.
public static class VegetationValidation
{
    public static void Run()
    {
        string folder = Path.GetFullPath(Path.Combine(Application.dataPath, "../../pack"));
        string path = Path.Combine(folder, "manifest.json");
        var manifest = JsonUtility.FromJson<Importer.Manifest>(File.ReadAllText(path));
        var expected = manifest.chunks.SelectMany(c =>
            JsonUtility.FromJson<Importer.ChunkData>(File.ReadAllText(Path.Combine(folder, c.file))).layers
            .SelectMany(l => l.instances)).Where(i => i.asset.StartsWith("manual-")).ToList();
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        Importer.ImportManifest(path);
        AssetDatabase.SaveAssets();
        if (!EditorSceneManager.SaveScene(scene, "Assets/Pilot.unity")) throw new Exception("Cannot save pilot");
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var reopened = EditorSceneManager.OpenScene("Assets/Pilot.unity");
        var actual = reopened.GetRootGameObjects().SelectMany(o => o.GetComponentsInChildren<EZEnvironmentInstance>(true))
            .Where(i => i.assetId.StartsWith("manual-")).ToArray();
        if (actual.Length != expected.Count || actual.Length == 0) throw new Exception("Placement count");
        foreach (var obj in actual)
        {
            var asset = manifest.assets.Single(a => a.id == obj.assetId);
            var point = expected.First(i => i.asset == obj.assetId && Vector3.Distance(obj.transform.position,
                new Vector3(-i.position[0], i.position[1], i.position[2])) < .001f);
            expected.Remove(point);
            var q = point.rotation;
            if (Quaternion.Angle(obj.transform.rotation, new Quaternion(q[0], -q[1], -q[2], q[3])) > .1f ||
                Vector3.Distance(obj.transform.localScale, new Vector3(point.scale[0],point.scale[1],point.scale[2])) > .001f)
                throw new Exception("Transform " + obj.assetId);
            var levels = obj.GetComponent<LODGroup>().GetLODs();
            if (levels.Length != 3) throw new Exception("LOD count");
            for (int k = 0; k < levels.Length; k++)
            {
                var lod = levels[k];
                if (Math.Abs(lod.screenRelativeTransitionHeight - asset.lods[k].screenRelativeHeight) > .0001f)
                    throw new Exception("LOD transition");
                int triangles = 0;
                foreach (var r in lod.renderers)
                {
                    if (r.sharedMaterials.Length == 0 || r.sharedMaterials.Any(m => m == null || !AssetDatabase.GetAssetPath(m).EndsWith(".mat")))
                        throw new Exception("Missing editable material");
                    var mesh = r.GetComponent<MeshFilter>().sharedMesh;
                    for (int part = 0; part < mesh.subMeshCount; part++) triangles += (int)mesh.GetIndexCount(part) / 3;
                }
                if (triangles != asset.lods[k].triangles) throw new Exception("Triangle count " + obj.assetId + " " + triangles);
            }
        }
        Debug.Log("VEGETATION PASS " + actual.Length + " placements after save and reopen");
    }
}
