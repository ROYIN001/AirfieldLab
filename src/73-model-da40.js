// The DA40's own 3D model (the DA40 180 and the DA40 D share one airframe, and the model's cowling is the 180's).
// Fixed gear on spring legs: the file has no oleo or arm nodes, so the loader turns each leg about its own hinge.
// The propeller hub stands 0.27 m above the CG, 0.32 m above the card's propulsion.layout point, where the blades would
// strike the ground. Its height is an estimate, read from the side view of the DA40 flight manual (data/LICENSE-DATA.md).
TYPE_MODELS.push({
  file: 'models/da40.json', types: ['da40_180', 'da40d'], parts: ['canopy', 'door', 'pilotR'],
  // The other pilot fills the look to the right, and his legs and hands lie over the flap switch, the stick and the pedals, which move without them
  inCockpit(N, on) { N.pilotR.visible = !on; },
});
