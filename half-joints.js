// The realistic trainers (dev/blender/build_person.py) have a second joint at
// every bend, named <joint>Half, that must turn half as far as the joint
// itself: skin between two bones follows it, so a raised arm or a bent knee
// keeps its shape instead of pinching. Clips do not carry these; the game
// turns them after everything else has moved the joints.
import * as THREE from './vendor/three.min.js';

const still = new THREE.Quaternion();

// Returns a function to call every frame once the joints are posed.
// A model without half joints gets one that does nothing.
export function halfJoints(model) {
  const pairs = [];
  model.traverse(half => {
    if (!half.name.endsWith('Half')) return;
    const joint = model.getObjectByName(half.name.slice(0, -4));
    if (joint) pairs.push([half, joint]);
  });
  return () => pairs.forEach(([half, joint]) => {
    half.quaternion.slerpQuaternions(still, joint.quaternion, 0.5);
    half.position.copy(joint.position);
  });
}
