const q = (hazard, question, options, answer, why) => ({ hazard, q: question, options, answer, why });

export const QUIZ = [
  q('heat', 'What do most materials do when they get hotter?', ['Shrink', 'Expand', 'Get denser', 'Stay the same'], 1, 'Particles vibrate more and sit further apart, so the material expands.'),
  q('heat', 'Why do long bridges and towers have expansion joints?', ['To look nice', 'To drain rain', 'To give material room to expand', 'To add weight'], 2, 'A gap lets the structure grow without building up stress.'),
  q('heat', 'Which formula gives the stress in a part that is heated but cannot expand?', ['σ = E·α·ΔT', 'F = m·a', 'p = ρ·g·h', 'E = m·c²'], 0, 'Stiffness (E) × expansion coefficient (α) × temperature change (ΔT).'),
  q('heat', 'What happens to structural steel in a very hot environment?', ['It gets stronger', 'It loses strength', 'It turns into concrete', 'Nothing at all'], 1, 'Steel softens as temperature rises, which is why it is fire-protected in real buildings.'),
  q('flood', 'Water pressure on a wall gets bigger as you go…', ['Higher', 'Deeper', 'Sideways', 'It never changes'], 1, 'p = ρ·g·h: more depth h means more pressure.'),
  q('flood', 'What is "scour"?', ['Water washing soil away from foundations', 'Rust on steel', 'A type of roof', 'Wind noise'], 0, 'Fast water removes the soil holding a foundation, so engineers drive piles deeper.'),
  q('flood', 'The upward push of water on a submerged object is called…', ['Friction', 'Tension', 'Buoyancy', 'Torque'], 2, 'Buoyancy equals the weight of water the object pushes aside.'),
  q('flood', 'What do foundation piles do?', ['Decorate the lobby', 'Carry the load into firm ground below', 'Cool the building', 'Catch lightning'], 1, 'Piles reach past soft or washed-out soil to something solid.'),
  q('typhoon', 'Wind pressure goes up with the ___ of the wind speed.', ['Square', 'Square root', 'Half', 'Inverse'], 0, 'q = ½·ρ·v². Double the speed gives four times the pressure.'),
  q('typhoon', 'Compared with ground level, wind high up is usually…', ['Slower', 'Faster', 'The same', 'Always zero'], 1, 'The ground drags on the air, so speed rises with height.'),
  q('typhoon', 'Which change best stops a tower tipping over?', ['A wider base', 'A thinner base', 'A taller top', 'More glass'], 0, 'A wider base gives the weight a longer lever arm to resist the overturning moment.'),
  q('typhoon', 'A turning effect of a force about a point is called a…', ['Pressure', 'Moment', 'Density', 'Frequency'], 1, 'Moment = force × perpendicular distance.'),
  q('quake', 'When a building\'s natural period matches the ground shaking, you get…', ['Resonance', 'Buoyancy', 'Refraction', 'Erosion'], 0, 'Each push arrives in time with the sway, so the sway grows and grows.'),
  q('quake', 'What does a tuned mass damper do?', ['Makes the tower heavier at the base', 'Swings against the sway to soak up energy', 'Cools the roof', 'Stops floods'], 1, 'Taipei 101 has a huge steel ball near the top that does exactly this.'),
  q('quake', 'Earthquake forces come mainly from the building\'s own…', ['Colour', 'Mass', 'Age', 'Windows'], 1, 'F = m·a: the ground accelerates and more mass means more force.'),
  q('quake', 'Which shape stays rigid without extra help?', ['Square', 'Rectangle', 'Triangle', 'Pentagon'], 2, 'That is why diagonal bracing splits a frame into triangles.'),
  q('tsunami', 'The drag force of moving water depends on speed…', ['Squared', 'Not at all', 'Halved', 'Cubed root'], 0, 'F = ½·ρ·Cd·A·u².'),
  q('tsunami', 'Why does water hit much harder than wind at the same speed?', ['It is colder', 'It is about 800 times denser', 'It is blue', 'It is quieter'], 1, 'Sea water is about 1025 kg/m³; air is about 1.2 kg/m³.'),
  q('tsunami', 'Some coastal buildings keep their ground floor open so that…', ['Water can flow through', 'Cars look nice', 'Wind stops', 'They weigh more'], 0, 'Less area facing the wave means less force on the structure.'),
  q('tsunami', 'What makes a tsunami especially destructive besides the water?', ['Debris carried in it', 'Its smell', 'Its sound', 'Moonlight'], 0, 'Boats, cars and logs act like battering rams.'),
];
