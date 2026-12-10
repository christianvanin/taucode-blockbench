import crypto from "node:crypto";
import { findOutlinerGroup } from "./bbmodel-engine.js";

export function createAnimation(model, { name, length = 2.0, loop = "loop", snapping = 24 }) {
  let anim = model.animations.find((a) => a.name === name);
  if (anim) { anim.length = length; anim.loop = loop; anim.snapping = snapping; return anim; }
  anim = { uuid: crypto.randomUUID(), name, loop, override: false, length, snapping, selected: false, saved: true, path: "", anim_time_update: "", blend_weight: "", start_delay: "", loop_delay: "", animators: {} };
  model.animations.push(anim);
  return anim;
}
export function addKeyframes(model, { animationName, boneName, keyframes = [] }) {
  let anim = model.animations.find((a) => a.name === animationName);
  if (!anim) anim = createAnimation(model, { name: animationName });
  const group = findOutlinerGroup(model.outliner, boneName), boneUuid = group ? group.uuid : boneName, resolvedName = group ? group.name : boneName;
  if (!anim.animators[boneUuid]) anim.animators[boneUuid] = { name: resolvedName, type: "bone", keyframes: [] };
  const animator = anim.animators[boneUuid]; let maxTime = Number(anim.length || 0);
  for (const kf of keyframes) {
    const t = Number(kf.time || 0); if (t > maxTime) maxTime = t;
    const val = kf.value || [0, 0, 0];
    animator.keyframes.push({ channel: kf.channel || "rotation", data_points: [{ x: val[0] ?? 0, y: val[1] ?? 0, z: val[2] ?? 0 }], uuid: crypto.randomUUID(), time: t, color: -1, interpolation: kf.interpolation || "linear" });
  }
  if (maxTime > anim.length) anim.length = maxTime;
  return { animation: anim.name, bone: resolvedName, totalKeyframes: animator.keyframes.length, length: anim.length };
}
export function applyAnimationPreset(model, { preset, boneName, animationName, length = 2.0, amplitude = 1.0 }) {
  const animName = animationName || preset;
  createAnimation(model, { name: animName, length, loop: "loop" });
  const half = length / 2, q1 = length / 4, q3 = (length * 3) / 4;
  let keyframes = [];
  if (preset === "idle_breathe") keyframes = [{ channel: "position", time: 0, value: [0, 0, 0], interpolation: "catmullrom" }, { channel: "position", time: half, value: [0, 0.5 * amplitude, 0], interpolation: "catmullrom" }, { channel: "position", time: length, value: [0, 0, 0], interpolation: "catmullrom" }];
  else if (preset === "hover") keyframes = [{ channel: "position", time: 0, value: [0, 0, 0], interpolation: "catmullrom" }, { channel: "position", time: half, value: [0, 2.0 * amplitude, 0], interpolation: "catmullrom" }, { channel: "position", time: length, value: [0, 0, 0], interpolation: "catmullrom" }];
  else if (preset === "spin") keyframes = [{ channel: "rotation", time: 0, value: [0, 0, 0], interpolation: "linear" }, { channel: "rotation", time: half, value: [0, 180, 0], interpolation: "linear" }, { channel: "rotation", time: length, value: [0, 360, 0], interpolation: "linear" }];
  else if (preset === "walk_swing") keyframes = [{ channel: "rotation", time: 0, value: [0, 0, 0], interpolation: "catmullrom" }, { channel: "rotation", time: q1, value: [25 * amplitude, 0, 0], interpolation: "catmullrom" }, { channel: "rotation", time: half, value: [0, 0, 0], interpolation: "catmullrom" }, { channel: "rotation", time: q3, value: [-25 * amplitude, 0, 0], interpolation: "catmullrom" }, { channel: "rotation", time: length, value: [0, 0, 0], interpolation: "catmullrom" }];
  else if (preset === "doors_open") keyframes = [{ channel: "rotation", time: 0, value: [0, 0, 0], interpolation: "catmullrom" }, { channel: "rotation", time: half, value: [0, 85 * amplitude, 0], interpolation: "catmullrom" }, { channel: "rotation", time: length, value: [0, 0, 0], interpolation: "catmullrom" }];
  else throw new Error(`Unknown preset: ${preset}`);
  return addKeyframes(model, { animationName: animName, boneName, keyframes });
}
