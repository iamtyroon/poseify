/**
 * Identity of a mesh a scene author embedded in a scene. Name plus length is
 * enough to tell the 37 library meshes apart without hashing megabytes of OBJ
 * text on every scene load (checked: no two library meshes collide).
 */
export function customPropKey(name: string, data: string): string {
  return `${name}:${data.length}`;
}
