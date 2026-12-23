export let physicsConfig: any = null;
let lastPhysicsConfigText: string | null = null;

export async function fetchPhysicsConfig() {
  try {
    const res = await fetch('/physics.json');
    if (res.ok) {
      const text = await res.text();
      if (lastPhysicsConfigText !== null && lastPhysicsConfigText !== text) {
        if (window.confirm("Physics configuration updated. Restart game to apply?")) {
          window.location.reload();
        }
      }
      lastPhysicsConfigText = text;
      physicsConfig = JSON.parse(text);
    }
  } catch (e) {
    console.error('Failed to fetch physics config', e);
  }
}
