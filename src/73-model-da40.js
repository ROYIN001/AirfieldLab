// The DA40's own 3D model (the DA40 180 and the DA40 D share one airframe, and the model's cowling is the 180's).
// Fixed gear on spring legs: the file has no oleo or arm nodes, so the loader turns each leg about its own hinge.
// The propeller hub stands 0.32 m above the card's propulsion.layout point: with the hub there, 0.05 m under the CG, the
// blades would strike the ground (an estimate read from the flight manual's three-view, see data/LICENSE-DATA.md).
TYPE_MODELS.push({ file: 'models/da40.json', types: ['da40_180', 'da40d'], parts: ['canopy', 'door', 'pilotR'] });
