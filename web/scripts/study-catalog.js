// Study routes: one entry per handbook section with its reading-list numbers and goal.
// needs: prerequisite sections ("1.1" in this course, "EEE 209/3.1" in another).
// Shapes: context/study.md.
window.BUET_STUDY = {
  "L1T1": [
    {"code": "CSE 109", "title": "Computer Programming", "topics": [
      {"section": "1.1", "title": "Algorithms and structured C", "heading": "Principles", "reading": [0], "goal": "Trace a loop or switch by hand, predicting every printed value, before checking it against the code."},
      {"section": "2.1", "needs": ["1.1"], "title": "Functions and arrays", "heading": "Principles", "reading": [0], "goal": "Write a function with a clear contract, trace a recursive call stack, and index arrays and strings without overrunning them."},
      {"section": "3.1", "needs": ["2.1"], "title": "Pointers, records and files", "heading": "Principles", "reading": [0], "goal": "Draw memory boxes for pointer and dynamic-allocation code, then read and write structures through a file."},
      {"section": "4.1", "needs": ["3.1"], "title": "Object-oriented programming in C++", "heading": "Principles", "reading": [0], "goal": "Predict which overload or virtual function runs and in what order constructors and destructors fire."}
    ]},
    {"code": "EEE 101", "title": "Electrical Circuits I", "topics": [
      {"section": "1.1", "title": "Basic concepts and DC circuit laws", "heading": "Principles", "reading": [0], "goal": "Apply KCL, KVL and the passive sign convention, then reduce resistor networks with division rules and wye-delta."},
      {"section": "2.1", "needs": ["1.1"], "title": "Systematic network analysis", "heading": "Principles", "reading": [0], "goal": "Write node and mesh equations with dependent sources, using a supernode or supermesh where a source sits between nodes."},
      {"section": "3.1", "needs": ["2.1"], "title": "Network theorems", "heading": "Principles", "reading": [0], "goal": "Find a Thevenin or Norton equivalent, including dependent sources, and use it for maximum power transfer."},
      {"section": "4.1", "needs": ["3.1"], "title": "Inductance, capacitance and first-order circuits", "heading": "Principles", "reading": [0], "goal": "Use continuity of capacitor voltage and inductor current to find the initial, final and time-constant values of an RC or RL response."},
      {"section": "5.1", "needs": ["4.1"], "title": "Second-order circuits", "heading": "Principles", "reading": [0], "goal": "Classify a series or parallel RLC response from its characteristic roots and fix the constants from the initial value and derivative."},
      {"section": "6.1", "needs": ["1.1"], "title": "Magnetic circuits", "heading": "Principles", "reading": [0], "goal": "Model a core with air gaps as a reluctance network and use the B-H curve to find the mmf or flux needed."}
    ]},
    {"code": "MATH 157", "title": "Calculus I", "topics": [
      {"section": "1.1", "title": "Limits and higher differentiation", "heading": "Principles", "reading": [0], "goal": "Test continuity and differentiability at a point and find nth derivatives with Leibnitz's theorem."},
      {"section": "2.1", "needs": ["1.1"], "title": "Mean value theorems and expansions", "heading": "Principles", "reading": [0], "goal": "Check the hypotheses of Rolle's and the mean value theorem, expand a function in Taylor or Maclaurin series, and evaluate indeterminate forms."},
      {"section": "3.1", "needs": ["1.1"], "title": "Partial derivatives and curve geometry", "heading": "Principles", "reading": [0], "goal": "Apply Euler's theorem for homogeneous functions and find tangents, normals, extrema, curvature and asymptotes."},
      {"section": "4.1", "title": "Techniques and definite integrals", "heading": "Principles", "reading": [0], "goal": "Choose a substitution or reduction formula for an integral and evaluate definite and improper integrals using their properties."},
      {"section": "5.1", "needs": ["4.1"], "title": "Beta, Gamma and geometric integrals", "heading": "Principles", "reading": [0], "goal": "Convert an integral to Beta or Gamma form and compute areas, arc lengths and volumes of revolution."}
    ]},
    {"code": "MATH 159", "title": "Calculus II", "topics": [
      {"section": "1.1", "title": "Complex numbers and differentiation", "heading": "Principles", "reading": [0], "goal": "Find roots of complex numbers and test analyticity with the Cauchy-Riemann equations."},
      {"section": "2.1", "needs": ["1.1"], "title": "Complex series and contour integration", "heading": "Principles", "reading": [0], "goal": "Apply Cauchy's theorem and integral formula to contour integrals and find the radius of convergence of a series."},
      {"section": "3.1", "needs": ["2.1"], "title": "Laurent series and residues", "heading": "Principles", "reading": [0], "goal": "Expand a function in its Laurent series for a given annulus, classify singularities and evaluate integrals with residues."},
      {"section": "4.1", "title": "Vector algebra and differential operators", "heading": "Principles", "reading": [0], "goal": "Compute gradient, divergence and curl, and use them for directional derivatives, normals and solenoidal or irrotational fields."},
      {"section": "5.1", "needs": ["4.1"], "title": "Vector integral theorems", "heading": "Principles", "reading": [0], "goal": "Evaluate line and surface integrals and verify Green's, Gauss's or Stokes' theorem on a given region."}
    ]},
    {"code": "PHY 121", "title": "Waves and Oscillations, Optics and Thermal Physics", "topics": [
      {"section": "1.1", "title": "Oscillators", "heading": "Principles", "reading": [0], "goal": "Write the equation of motion for a free, damped or driven oscillator and interpret its energy, quality factor and resonance."},
      {"section": "2.1", "needs": ["1.1"], "title": "Travelling and standing waves", "heading": "Principles", "reading": [0], "goal": "Derive the wave equation for a string, then relate wave speed, energy transport and standing-wave modes."},
      {"section": "3.1", "title": "Image formation and interference", "heading": "Principles", "reading": [0], "goal": "Identify lens aberrations, then find fringe positions in Young's, thin-film and Newton's ring experiments from the path difference."},
      {"section": "4.1", "needs": ["3.1"], "title": "Diffraction and polarization", "heading": "Principles", "reading": [0], "goal": "Locate minima in single-slit and grating patterns, apply resolving power, and use Malus's and Brewster's laws."},
      {"section": "5.1", "title": "Thermal physics", "heading": "Principles", "reading": [0], "goal": "Use kinetic theory and the laws of thermodynamics to find work, heat and entropy change, then apply Maxwell's relations."}
    ]}
  ],
  "L1T2": [
    {"code": "EEE 105", "title": "Electrical Circuits II", "topics": [
      {"section": "1.1", "title": "Phasors and AC network analysis", "heading": "Principles", "reading": [0], "goal": "Convert sources and elements to phasors and impedances, then solve AC circuits with nodal, mesh and Thevenin methods."},
      {"section": "2.1", "needs": ["1.1"], "title": "AC power and switching", "heading": "Principles", "reading": [0], "goal": "Find average, reactive and complex power and correct the power factor, then add a switching transient to the sinusoidal steady state."},
      {"section": "3.1", "needs": ["2.1"], "title": "Three-phase circuits", "heading": "Principles", "reading": [0], "goal": "Reduce a balanced Y or delta circuit to its per-phase equivalent and measure three-phase power with two wattmeters."},
      {"section": "4.1", "needs": ["1.1"], "title": "Magnetic coupling and transformers", "heading": "Principles", "reading": [0], "goal": "Apply the dot convention to coupled coils and reflect impedances through linear and ideal transformers."},
      {"section": "5.1", "needs": ["1.1"], "title": "Frequency response and passive filters", "heading": "Principles", "reading": [0], "goal": "Find resonance, bandwidth and Q of RLC circuits and sketch Bode plots of passive filters."},
      {"section": "6.1", "needs": ["5.1"], "title": "Nonsinusoidal periodic circuits", "heading": "Principles", "reading": [0], "goal": "Decompose a periodic waveform into a Fourier series and find each harmonic's response, the rms value and the power."}
    ]},
    {"code": "PHY 165", "title": "Electricity and Magnetism, Modern Physics and Mechanics", "topics": [
      {"section": "1.1", "title": "Coulomb's law", "heading": "Principles", "reading": [0], "goal": "Add the Coulomb forces from several point charges as vectors."},
      {"section": "2.1", "needs": ["1.1"], "title": "Electric fields", "heading": "Principles", "reading": [0], "goal": "Find the field of point charges, dipoles and continuous charge distributions by integration."},
      {"section": "3.1", "needs": ["2.1"], "title": "Electric flux and Gauss's law", "heading": "Principles", "reading": [0], "goal": "Choose a Gaussian surface from the symmetry and find the field of spheres, lines and sheets."},
      {"section": "4.1", "needs": ["3.1"], "title": "Electric potential and gradient", "heading": "Solution", "reading": [0], "goal": "Find the potential by integrating the field or summing over charges, and recover the field as the negative gradient."},
      {"section": "5.1", "needs": ["4.1"], "title": "Capacitance and dielectrics", "heading": "Principles", "reading": [0], "goal": "Find the capacitance and stored energy of common geometries and the effect of a dielectric."},
      {"section": "6.1", "title": "Current and resistance", "heading": "Principles", "reading": [0], "goal": "Relate current density, drift velocity and resistivity, and find the resistance of a shaped conductor."},
      {"section": "7.1", "needs": ["6.1"], "title": "Magnetic fields", "heading": "Principles", "reading": [0], "goal": "Use the Lorentz force and the Biot-Savart and Ampere laws to find the forces on and fields of currents."},
      {"section": "8.1", "needs": ["7.1"], "title": "Induction", "heading": "Principles", "reading": [0], "goal": "Apply Faraday's and Lenz's laws to find induced EMF, and compute self and mutual inductance."},
      {"section": "9.1", "needs": ["7.1"], "title": "Magnetic properties of materials", "heading": "Principles", "reading": [0], "goal": "Distinguish dia-, para- and ferromagnetism using magnetization, susceptibility and hysteresis."},
      {"section": "10.1", "needs": ["8.1"], "title": "Maxwell's equations", "heading": "Solution", "reading": [0], "goal": "State Maxwell's equations in integral and differential form and explain the displacement current."},
      {"section": "11.1", "title": "Special theory of relativity", "heading": "Principles", "reading": [0], "goal": "Apply the Lorentz transformation to time dilation, length contraction and relativistic energy and momentum."},
      {"section": "12.1", "title": "Particle nature of radiation", "heading": "Photon", "reading": [0], "goal": "Use the photoelectric effect, Compton scattering and pair production to treat light as photons."},
      {"section": "13.1", "needs": ["12.1"], "title": "Wave nature of matter", "heading": "Principles", "reading": [0], "goal": "Find the de Broglie wavelength of a particle and explain the electron diffraction evidence."},
      {"section": "14.1", "title": "Nuclear physics", "heading": "Principles", "reading": [0], "goal": "Compute binding energy, Q-values and radioactive decay from the half-life and activity."},
      {"section": "15.1", "title": "Classical mechanics: conservation laws and gravity", "heading": "Principles", "reading": [0], "goal": "Apply conservation of energy and momentum, and use gravitation and Kepler's laws for orbits."},
      {"section": "16.1", "needs": ["12.1"], "title": "Particle properties of waves", "heading": "Principles", "reading": [0], "goal": "Explain blackbody radiation and X-ray production in terms of photons."},
      {"section": "17.1", "needs": ["13.1"], "title": "Wave properties of particles", "heading": "Principles", "reading": [0], "goal": "Apply de Broglie waves, group and phase velocity and the uncertainty principle."},
      {"section": "18.1", "needs": ["17.1"], "title": "Quantum mechanics", "heading": "Wavefunctions", "reading": [0], "goal": "Solve the Schrodinger equation for a particle in a box or at a step and interpret the wavefunction as a probability."}
    ]},
    {"code": "CHEM 101", "title": "Chemistry", "topics": [
      {"section": "1.1", "title": "Atomic structure", "heading": "Principles", "reading": [0], "goal": "Use Bohr's model and the quantum numbers to compute hydrogen-like energy levels and write electron configurations."},
      {"section": "2.1", "needs": ["1.1"], "title": "Periodic table", "heading": "Principles", "reading": [0], "goal": "Explain the trends in size, ionization energy and electronegativity using effective nuclear charge and screening."},
      {"section": "3.1", "needs": ["2.1"], "title": "Chemical bonds", "heading": "Principles", "reading": [0], "goal": "Predict molecular shape with VSEPR and hybridization, and bond order and magnetism from an MO diagram."},
      {"section": "4.1", "title": "Acids and bases", "heading": "Principles", "reading": [0], "goal": "Classify acids and bases by the Arrhenius, Bronsted and Lewis definitions and compute the pH of weak acids and buffers."},
      {"section": "5.1", "title": "Solutions", "heading": "Principles", "reading": [0], "goal": "Calculate concentrations and colligative properties, including osmotic pressure and the molar mass it implies."},
      {"section": "6.1", "title": "Phase rule and phase diagrams", "heading": "Principles", "reading": [0], "goal": "Apply the phase rule and read the phases, triple point and degrees of freedom from a one-component phase diagram."},
      {"section": "7.1", "title": "Thermochemistry", "heading": "Principles", "reading": [0], "goal": "Use Hess's law and bond or formation enthalpies to find reaction heats, and Kirchhoff's equation for their change with temperature."},
      {"section": "8.1", "needs": ["7.1"], "title": "Chemical kinetics and equilibria", "heading": "Principles", "reading": [0], "goal": "Find the rate law, order and half-life from data, apply the Arrhenius equation, and shift an equilibrium with Le Chatelier's principle."},
      {"section": "9.1", "needs": ["8.1"], "title": "Electrochemistry", "heading": "Principles", "reading": [0], "goal": "Write cell reactions, compute the EMF with the Nernst equation, and relate conductance to concentration."}
    ]},
    {"code": "MATH 257", "title": "Ordinary and Partial Differential Equations", "topics": [
      {"section": "1.1", "title": "Introduction to ODEs", "heading": "Principles", "reading": [0], "goal": "Classify a differential equation by order, degree and linearity, and form one by eliminating arbitrary constants."},
      {"section": "2.1", "needs": ["1.1"], "title": "First-order ODEs", "heading": "Principles", "reading": [0], "goal": "Identify a first-order equation as separable, homogeneous, exact, linear or Bernoulli and solve it, with an integrating factor if needed."},
      {"section": "3.1", "needs": ["2.1"], "title": "Higher-order linear ODEs with constant coefficients", "heading": "Principles", "reading": [0], "goal": "Find the complementary function from the auxiliary equation and a particular integral by the operator method or undetermined coefficients."},
      {"section": "4.1", "needs": ["3.1"], "title": "Cauchy-Euler and Legendre equations", "heading": "Cauchy", "reading": [0], "goal": "Turn a Cauchy-Euler or Legendre equation into one with constant coefficients by substitution, then solve it."},
      {"section": "5.1", "needs": ["3.1"], "title": "Variation of parameters", "heading": "Variation", "reading": [0], "goal": "Build a particular solution by variation of parameters using the Wronskian."},
      {"section": "6.1", "needs": ["3.1"], "title": "Factorization of operators", "heading": "Ordered", "reading": [0], "goal": "Factor a variable-coefficient operator in the right order and solve by successive first-order integrations."},
      {"section": "7.1", "needs": ["3.1"], "title": "Reduction of order and missing variables", "heading": "Reduction", "reading": [0], "goal": "Use one known solution to reduce the order, and solve equations with the dependent or independent variable missing."},
      {"section": "8.1", "needs": ["3.1"], "title": "Series solutions (Frobenius method)", "heading": "Principles", "reading": [0], "goal": "Classify ordinary and regular singular points, find the indicial roots and build series solutions from the recurrence relation."},
      {"section": "9.1", "needs": ["2.1", "3.1"], "title": "Applications of ODEs", "heading": "Differential", "reading": [0], "goal": "Model growth, cooling, circuits or vibrations with an ODE and interpret the solution."},
      {"section": "10.1", "title": "Introduction to PDEs", "heading": "Principles", "reading": [0], "goal": "Form a partial differential equation by eliminating arbitrary constants or functions."},
      {"section": "11.1", "needs": ["10.1"], "title": "First-order linear PDEs", "heading": "Characteristics", "reading": [0], "goal": "Solve Lagrange's linear equation Pp + Qq = R from its auxiliary equations."},
      {"section": "12.1", "needs": ["11.1"], "title": "First-order nonlinear PDEs", "heading": "Charpit", "reading": [0], "goal": "Find complete integrals of nonlinear first-order equations with the standard forms or Charpit's method."},
      {"section": "13.1", "needs": ["10.1"], "title": "Linear PDEs with constant coefficients", "heading": "Constant", "reading": [0], "goal": "Find the complementary function and particular integral of a linear PDE with constant coefficients."},
      {"section": "14.1", "needs": ["13.1"], "title": "Linear PDEs with variable coefficients", "heading": "Principles", "reading": [0], "goal": "Classify a second-order PDE and reduce a variable-coefficient equation to constant coefficients by substitution."},
      {"section": "15.1", "needs": ["13.1"], "title": "Boundary value problems (separation of variables)", "heading": "Method", "reading": [0], "goal": "Solve the heat or wave equation with boundary and initial conditions by separation of variables and Fourier series."}
    ]},
    {"code": "HUM 277", "title": "Fundamentals of Economics", "topics": [
      {"section": "1.1", "title": "Introduction to economics and basic concepts", "heading": "Principles", "reading": [0], "goal": "Define scarcity, opportunity cost and the production possibility frontier, and separate micro from macroeconomics."},
      {"section": "2.1", "needs": ["1.1"], "title": "Demand", "heading": "Principles", "reading": [0], "goal": "Explain the law of demand and tell a movement along the demand curve from a shift of it."},
      {"section": "3.1", "needs": ["1.1"], "title": "Supply", "heading": "Principles", "reading": [0], "goal": "Explain the law of supply and the factors that shift the supply curve."},
      {"section": "4.1", "needs": ["2.1", "3.1"], "title": "Market equilibrium", "heading": "Principles", "reading": [0], "goal": "Solve demand and supply equations for the equilibrium and show the effect of shifts, taxes and price controls."},
      {"section": "5.1", "needs": ["2.1"], "title": "Elasticities of demand", "heading": "Principles", "reading": [0], "goal": "Calculate price, income and cross elasticity and relate price elasticity to total revenue."},
      {"section": "6.1", "needs": ["2.1"], "title": "Consumer behaviour (cardinal and ordinal)", "heading": "Principles", "reading": [0], "goal": "Derive consumer equilibrium from marginal utility and from indifference curves with the budget line."},
      {"section": "7.1", "title": "Theory of production", "heading": "Principles", "reading": [0], "goal": "Explain the law of variable proportions and returns to scale using total, average and marginal product."},
      {"section": "8.1", "needs": ["7.1"], "title": "Theory of cost", "heading": "Principles", "reading": [0], "goal": "Derive the short-run cost curves and explain why marginal cost cuts average cost at its minimum."},
      {"section": "9.1", "needs": ["8.1"], "title": "Perfect competition", "heading": "Principles", "reading": [0], "goal": "Find a competitive firm's profit-maximizing output and its short-run and long-run equilibrium."},
      {"section": "10.1", "needs": ["9.1"], "title": "Monopoly", "heading": "Principles", "reading": [0], "goal": "Find monopoly price and output from MR = MC, compare them with perfect competition, and explain price discrimination."},
      {"section": "11.1", "title": "Localization of industries", "heading": "Principles", "reading": [0], "goal": "List the factors that decide where industries locate and explain their effects."},
      {"section": "12.1", "title": "Division of labour", "heading": "Principles", "reading": [0], "goal": "Explain the advantages and drawbacks of division of labour and what limits it."},
      {"section": "13.1", "title": "The data of macroeconomics", "heading": "Principles", "reading": [0], "goal": "Compute GDP by the expenditure, income and value-added methods and separate nominal from real GDP with a price index."},
      {"section": "14.1", "needs": ["13.1"], "title": "National income: where it comes from and where it goes", "heading": "Principles", "reading": [0], "goal": "Use the production function and the market for loanable funds to explain how output is shared and how saving equals investment."},
      {"section": "15.1", "needs": ["13.1"], "title": "Money and inflation", "heading": "Principles", "reading": [0], "goal": "Apply the quantity theory of money and the Fisher effect to explain inflation and its costs."},
      {"section": "16.1", "needs": ["14.1", "15.1"], "title": "Aggregate demand: the IS-LM model", "heading": "Principles", "reading": [0], "goal": "Derive the IS and LM curves and find the effect of fiscal and monetary policy on income and the interest rate."},
      {"section": "17.1", "needs": ["14.1"], "title": "Economic growth and development", "heading": "Principles", "reading": [0], "goal": "Use the Solow model to find the steady state and explain the roles of saving, population growth and technology."}
    ]}
  ],
  "L2T1": [
    {"code": "EEE 201", "title": "Electronic Circuits I", "topics": [
      {"section": "1.1", "title": "Semiconductors and the pn junction", "heading": "Semiconductor", "reading": [0], "goal": "Relate carrier concentrations to doping, then explain the depletion region, junction current and capacitance under bias."},
      {"section": "2.1", "needs": ["1.1"], "title": "Ideal diode and diode models", "heading": "The", "reading": [1, 2], "goal": "Choose an ideal, constant-drop or exponential diode model and use it to find the operating point."},
      {"section": "2.4", "needs": ["2.1"], "title": "Zener diodes and rectifier circuits", "heading": "Operation", "reading": [1, 2, 3], "goal": "Design a Zener regulator and find the peak, average and ripple voltages of half- and full-wave rectifiers."},
      {"section": "2.6", "needs": ["2.1"], "title": "Limiting, clamping and voltage multiplier circuits", "heading": "Limiting", "reading": [1, 3], "goal": "Sketch the output of a limiter or clamper for a given input by tracking when each diode conducts."},
      {"section": "3.1", "needs": ["1.1"], "title": "BJT operation and DC analysis", "heading": "Device", "reading": [4, 5, 6], "goal": "Identify the BJT's mode of operation and solve a DC circuit for its collector current and node voltages."},
      {"section": "3.5", "needs": ["3.1"], "title": "BJT biasing", "heading": "Biasing", "reading": [4, 6], "goal": "Design a stable bias network and check how far the Q-point moves when beta changes."},
      {"section": "3.6", "needs": ["3.5"], "title": "BJT small-signal models and amplifier configurations", "heading": "Small-Signal", "reading": [4, 7], "goal": "Draw the hybrid-pi or T model and find the gain, input and output resistance of CE, CB and CC stages."},
      {"section": "4.1", "needs": ["1.1"], "title": "MOSFET operation and DC analysis", "heading": "Device", "reading": [8, 9, 10], "goal": "Check whether a MOSFET is in cutoff, triode or saturation and solve its DC circuit."},
      {"section": "4.5", "needs": ["4.1", "3.6"], "title": "MOSFET biasing, small-signal models and amplifiers", "heading": "Biasing", "reading": [8, 11], "goal": "Bias a MOSFET stage, then find the gain and resistances of CS, CG and CD amplifiers from the small-signal model."},
      {"section": "4.9", "needs": ["4.1"], "title": "CMOS inverter and depletion-type MOSFET", "heading": "The", "reading": [8], "goal": "Derive the CMOS inverter's voltage transfer characteristic and its noise margins."},
      {"section": "5.1", "needs": ["3.6"], "title": "Power amplifiers", "heading": "Classes", "reading": [12], "goal": "Compare class A, B and AB operation and compute output power, efficiency and device dissipation."}
    ]},
    {"code": "EEE 203", "title": "Energy Conversion I", "topics": [
      {"section": "1.1", "title": "Transformer construction, ideal and real transformers", "heading": "Construction", "reading": [1, 2, 4, 5], "goal": "Explain the ideal transformer relations and how core loss, leakage flux and magnetizing current make a real transformer differ."},
      {"section": "1.2", "needs": ["1.1"], "title": "Equivalent circuits and open- and short-circuit tests", "heading": "Transformer", "reading": [4, 5], "goal": "Find the equivalent-circuit parameters from open- and short-circuit test data and refer them to either side."},
      {"section": "1.3", "needs": ["1.2"], "title": "Voltage regulation and efficiency", "heading": "Voltage", "reading": [4, 5], "goal": "Compute voltage regulation and efficiency at a given load and power factor, including all-day efficiency."},
      {"section": "1.4", "needs": ["1.2"], "title": "Autotransformers", "heading": "Autotransformers", "reading": [4, 6], "goal": "Find the power rating gain and the winding currents of an autotransformer made from a two-winding transformer."},
      {"section": "1.5", "needs": ["1.3"], "title": "Three-phase transformers and parallel operation", "heading": "Three-Phase", "reading": [4, 6], "goal": "Analyse Y and delta transformer connections and find how load divides between transformers in parallel."},
      {"section": "2.1", "title": "Rotating magnetic field and AC machine principles", "heading": "Rotating", "reading": [1, 3], "goal": "Show how three-phase currents create a rotating field and find the synchronous speed and induced voltage."},
      {"section": "2.2", "needs": ["2.1"], "title": "Induction motor equivalent circuit and tests", "heading": "Induction", "reading": [8, 9], "goal": "Build the per-phase equivalent circuit and get its parameters from no-load, blocked-rotor and DC tests."},
      {"section": "2.3", "needs": ["2.2"], "title": "Power flow, losses and efficiency", "heading": "Power", "reading": [8, 9], "goal": "Trace power from the input through the air gap to the shaft and compute slip, torque, losses and efficiency."},
      {"section": "2.4", "needs": ["2.3"], "title": "Torque-speed characteristics and NEMA classes", "heading": "Torque-Speed", "reading": [8, 9], "goal": "Find the starting and maximum torque from the Thevenin equivalent and explain how rotor resistance shapes the curve."},
      {"section": "2.5", "needs": ["2.4"], "title": "Starting, braking and speed control", "heading": "Starting", "reading": [8, 10], "goal": "Compare starting methods and speed control by voltage, frequency, pole changing and rotor resistance."},
      {"section": "2.6", "needs": ["2.4"], "title": "Induction generators", "heading": "Induction", "reading": [8, 10], "goal": "Explain how an induction machine generates above synchronous speed and how a standalone one is excited."}
    ]},
    {"code": "EEE 211", "title": "Continuous Signals and Linear Systems", "topics": [
      {"section": "1.1", "title": "Elementary signals and time transformations", "heading": "Elementary", "reading": [1], "goal": "Sketch a signal after shifting, scaling and reversal, and write it with steps, ramps and impulses."},
      {"section": "1.3", "needs": ["1.1"], "title": "Periodic, energy and power signals", "heading": "Periodic", "reading": [1], "goal": "Find the fundamental period of a sum of signals and decide whether a signal is an energy or a power signal."},
      {"section": "2.1", "needs": ["1.1"], "title": "System properties and LTI convolution", "heading": "Classification", "reading": [2], "goal": "Test linearity, time invariance, causality and stability, then compute a convolution integral."},
      {"section": "2.3", "needs": ["2.1"], "title": "Differential equations and state variables", "heading": "Systems", "reading": [2], "goal": "Solve an LTI differential equation for its impulse response and write its state-variable form."},
      {"section": "3.1", "needs": ["2.1"], "title": "Fourier series and its properties", "heading": "Orthogonal", "reading": [3], "goal": "Compute exponential Fourier coefficients and use the properties to find the coefficients of related signals."},
      {"section": "3.5", "needs": ["3.1"], "title": "Systems with periodic inputs", "heading": "Systems", "reading": [3], "goal": "Find a system's steady-state output to a periodic input from its frequency response at each harmonic."},
      {"section": "4.1", "needs": ["3.1"], "title": "Fourier transform and its properties", "heading": "The", "reading": [4], "goal": "Find a Fourier transform from the integral or from a table and properties, and the power spectrum of a periodic signal."},
      {"section": "4.4", "needs": ["4.1"], "title": "Filtering, modulation and sampling", "heading": "Applications", "reading": [4], "goal": "Use the Fourier transform to analyse filtering, amplitude modulation and sampling at the Nyquist rate."},
      {"section": "5.1", "needs": ["4.1"], "title": "Laplace transform, its inverse and convolution", "heading": "The", "reading": [5], "goal": "Find a Laplace transform and its region of convergence, and invert it by partial fractions."},
      {"section": "5.6", "needs": ["5.1", "2.3"], "title": "Simulation diagrams, applications and stability", "heading": "Simulation", "reading": [5], "goal": "Draw a simulation diagram, solve a circuit or system with the Laplace transform, and judge stability from the poles."},
      {"section": "6.1", "needs": ["2.3"], "title": "Electromechanical analogies", "heading": "Electromechanical", "reading": [6], "goal": "Convert a mechanical system into its force-voltage or force-current electrical analogue."}
    ]},
    {"code": "MATH 259", "title": "Linear Algebra", "topics": [
      {"section": "1.1", "title": "Linear systems and Gaussian elimination", "heading": "Introduction", "reading": [], "goal": "Reduce an augmented matrix to row echelon form and decide whether a system has no, one or infinitely many solutions."},
      {"section": "1.3", "needs": ["1.1"], "title": "Matrix operations and inverses", "heading": "Matrices", "reading": [], "goal": "Find an inverse by row-reducing [A | I] and use the algebraic properties of matrices."},
      {"section": "1.6", "needs": ["1.3"], "title": "Invertible, special and transformation matrices", "heading": "More", "reading": [], "goal": "Use the invertible matrix theorem and the properties of diagonal, triangular and symmetric matrices."},
      {"section": "2.1", "needs": ["1.3"], "title": "Determinants and Cramer's rule", "heading": "Determinants", "reading": [], "goal": "Evaluate determinants by cofactor expansion and row reduction, and solve systems with Cramer's rule."},
      {"section": "4.1", "needs": ["1.6"], "title": "Vector spaces, subspaces and linear independence", "heading": "Real", "reading": [], "goal": "Check the subspace conditions and test whether a set of vectors spans a space or is linearly independent."},
      {"section": "4.5", "needs": ["4.1"], "title": "Basis, dimension and change of basis", "heading": "Coordinates", "reading": [], "goal": "Find a basis and the dimension of a space and build the transition matrix between two bases."},
      {"section": "4.8", "needs": ["4.5"], "title": "Row, column and null spaces; rank and nullity", "heading": "Row", "reading": [], "goal": "Find bases for the row, column and null spaces and check the rank-nullity theorem."},
      {"section": "5.1", "needs": ["2.1", "4.5"], "title": "Eigenvalues, eigenvectors and diagonalization", "heading": "Eigenvalues", "reading": [], "goal": "Find eigenvalues and eigenvectors and diagonalize a matrix when it has enough independent eigenvectors."},
      {"section": "6.1", "needs": ["4.5"], "title": "Inner products, Gram-Schmidt and least squares", "heading": "Inner", "reading": [], "goal": "Orthonormalize a basis with Gram-Schmidt and fit data by least squares."},
      {"section": "7.1", "needs": ["5.1", "6.1"], "title": "Orthogonal diagonalization and quadratic forms", "heading": "Orthogonal", "reading": [], "goal": "Orthogonally diagonalize a symmetric matrix and use it to classify a quadratic form."},
      {"section": "8.1", "needs": ["4.5"], "title": "General linear transformations", "heading": "General", "reading": [], "goal": "Find the kernel, range and matrix of a linear transformation relative to given bases."},
      {"section": "9.1", "needs": ["1.3"], "title": "LU decomposition and singular values", "heading": "LU", "reading": [], "goal": "Factor a matrix as LU to solve systems, and find a singular value decomposition."},
      {"section": "10.11", "needs": ["1.6"], "title": "Applications: tomography and cryptography", "heading": "Computed", "reading": [], "goal": "Set up a computed tomography or Hill cipher problem as a linear system and solve it."}
    ]},
    {"code": "HUM 135", "title": "English", "topics": [
      {"section": "1.1", "title": "Literary texts", "heading": "Core", "reading": [], "goal": "Answer questions on theme, character and style in the prescribed texts, with evidence from the text."},
      {"section": "2.1", "title": "Grammar, vocabulary and diction", "heading": "Sentence", "reading": [], "goal": "Correct the errors in sentences and choose words by their precise meaning and usage."},
      {"section": "3.1", "title": "Amplification", "heading": "Amplification", "reading": [], "goal": "Expand a proverb or idea into a structured paragraph with examples."},
      {"section": "4.1", "title": "Precis, summary and paraphrase", "heading": "Pr", "reading": [], "goal": "Write a precis, summary or paraphrase that keeps the main ideas in about a third of the length."},
      {"section": "5.1", "title": "Reading comprehension", "heading": "Reading", "reading": [], "goal": "Answer comprehension questions on an unseen passage in your own words."},
      {"section": "6.1", "needs": ["2.1"], "title": "Business correspondence", "heading": "Business", "reading": [], "goal": "Write a business or job application letter with the correct format and tone."},
      {"section": "6.2", "title": "English phonetics and pronunciation", "heading": "English", "reading": [], "goal": "Transcribe words in phonetic symbols and mark their stress."},
      {"section": "7.1", "title": "Dialogue and oral communication", "heading": "Dialogue", "reading": [], "goal": "Write a natural dialogue for a given situation."},
      {"section": "7.2", "needs": ["2.1"], "title": "Essay, composition and report writing", "heading": "Essay", "reading": [], "goal": "Plan and write an essay or a formal report with a clear structure."},
      {"section": "8.1", "needs": ["2.1"], "title": "Sentence transformation and paragraph development", "heading": "Sentence", "reading": [], "goal": "Transform sentences between voice, narration and degree, and develop a unified paragraph."},
      {"section": "8.3", "title": "Short notes, citation and referencing", "heading": "Short", "reading": [], "goal": "Write short notes and brief answers, and cite sources correctly to avoid plagiarism."}
    ]}
  ],
  "L2T2": [
    {"code": "EEE 205", "title": "Energy Conversion II", "topics": [
      {"section": "1.1", "needs": ["EEE 209/3.1"], "title": "Windings, EMF and electromechanical energy conversion", "reading": [2, 10, 11], "goal": "Derive the sign of induced EMF and calculate torque from coenergy at fixed current."},
      {"section": "2.1", "needs": ["1.1"], "title": "Synchronous generators and parallel operation", "reading": [13, 14], "goal": "Draw the generator phasor diagram and explain how prime-mover input and excitation affect load sharing."},
      {"section": "2.2", "needs": ["2.1"], "title": "Synchronous motors", "reading": [15, 16], "goal": "Draw a motor phasor diagram and predict how excitation changes power factor."},
      {"section": "3.1", "needs": ["1.1"], "title": "DC machines", "reading": [6, 19, 20], "goal": "Use back EMF and torque equations to predict the speed change when load or field current changes."},
      {"section": "4.1", "needs": ["1.1"], "title": "Single-phase and special-purpose motors", "reading": [8, 21, 22], "goal": "Explain self-starting using forward and backward fields and compare starting methods."},
      {"section": "5.1", "title": "Photovoltaic power", "reading": [24, 25], "goal": "Read an I–V curve and explain how irradiance, temperature, and series or parallel connections shift the operating point."}
    ]},
    {"code": "EEE 207", "title": "Electronic Circuits II", "topics": [
      {"section": "1.1", "title": "Integrated-circuit bias, differential and multistage amplifiers", "reading": [4, 8, 27], "goal": "Find the DC operating point, then use the differential half circuit to estimate gain."},
      {"section": "1.2", "needs": ["1.1"], "title": "Frequency response", "reading": [10, 11, 29], "goal": "Identify the dominant poles and sketch asymptotic Bode magnitude slopes."},
      {"section": "1.3", "needs": ["1.2"], "title": "Feedback and stability", "reading": [13, 14], "goal": "Identify feedback topology, derive closed-loop gain, and interpret phase margin."},
      {"section": "1.4", "needs": ["1.1"], "title": "Power amplifiers", "reading": [16, 17], "goal": "Sketch the class B transfer characteristic and relate crossover distortion to device turn-on."},
      {"section": "2.1", "needs": ["1.1", "1.3"], "title": "Operational-amplifier circuits and non-idealities", "reading": [2, 28, 29, 44], "goal": "Apply KCL to an inverting amplifier and check when the virtual-ground approximation is valid."},
      {"section": "2.2", "needs": ["2.1", "1.2"], "title": "Active filters", "reading": [20, 21, 30], "goal": "Derive a filter's transfer function and predict the effect of changing cutoff or Q."},
      {"section": "3.1", "needs": ["2.1", "1.3"], "title": "Oscillators and waveform generation", "reading": [22, 23, 25], "goal": "Check the loop phase and gain and distinguish startup from steady oscillation."},
      {"section": "3.2", "needs": ["2.1"], "title": "555 timers and voltage regulators", "reading": [31, 32, 38], "goal": "Trace the capacitor thresholds in a 555 circuit and analyse one regulator operating limit."}
    ]},
    {"code": "EEE 209", "title": "Engineering Electromagnetics", "topics": [
      {"section": "1.1", "title": "Vectors, coordinates, and vector calculus", "reading": [4, 5, 9, 14], "goal": "Choose a coordinate system and compute one vector operator or flux integral in that system."},
      {"section": "2.1", "needs": ["1.1"], "title": "Electrostatics and Gauss’s law", "reading": [19, 20, 57], "goal": "Choose a Gaussian surface, justify its symmetry, then recover potential from the electric field."},
      {"section": "2.2", "needs": ["2.1"], "title": "Dielectrics, capacitance, boundary conditions and steady currents", "reading": [23, 24, 49], "goal": "Apply normal and tangential boundary conditions with a clearly defined interface normal."},
      {"section": "2.3", "needs": ["2.2"], "title": "Poisson and Laplace boundary-value problems", "reading": [27, 28], "goal": "Write the governing equation in a suitable coordinate system and apply all boundary conditions."},
      {"section": "3.1", "needs": ["1.1"], "title": "Magnetostatic fields, materials and inductance", "reading": [31, 32, 35, 36], "goal": "Select Ampère’s law or Biot–Savart, justify the choice, and connect field energy to inductance."},
      {"section": "4.1", "needs": ["2.2", "3.1"], "title": "Maxwell’s equations", "reading": [39, 40, 51], "goal": "Use the integral and differential forms to explain displacement current and induced emf."},
      {"section": "4.2", "needs": ["4.1"], "title": "Plane waves and interfaces", "reading": [43, 44, 65], "goal": "Find propagation direction, wave impedance, and the reflection coefficient at a normal interface."}
    ]},
    {"code": "MATH 357", "title": "Probability and Statistics", "topics": [
      {"section": "1.1", "title": "Descriptive statistics, grouped data and probability", "reading": [8, 9, 14, 15], "goal": "Build a frequency table, estimate mean and spread, and justify the setup of one basic probability problem."},
      {"section": "1.2", "needs": ["1.1"], "title": "Random variables and expectation", "reading": [19, 20, 22, 23], "goal": "Check normalization before computing expectation and variance."},
      {"section": "2.1", "needs": ["1.2"], "title": "Discrete distributions", "reading": [28, 29], "goal": "Choose between binomial, hypergeometric, and Poisson models from the problem assumptions."},
      {"section": "2.2", "needs": ["1.2"], "title": "Continuous distributions", "reading": [32, 33], "goal": "Choose a continuous model, state its support, then calculate a tail probability."},
      {"section": "3.1", "needs": ["2.2"], "title": "Sampling distributions and estimation", "reading": [37, 38, 42, 43], "goal": "Identify the sampling distribution and construct an interval from stated assumptions."},
      {"section": "3.2", "needs": ["3.1"], "title": "Hypothesis testing", "reading": [51, 52], "goal": "Write the hypotheses and tail direction before choosing a test statistic."},
      {"section": "4.1", "needs": ["1.1", "3.1"], "title": "Regression and correlation", "reading": [58, 59], "goal": "Fit and interpret a slope and check what the residuals imply."},
      {"section": "4.2", "needs": ["3.2"], "title": "Analysis of variance", "reading": [64, 65], "goal": "Build an ANOVA table and state the assumptions and the meaning of the F-test result."}
    ]},
    {"code": "ME 267", "title": "Mechanical Engineering Fundamentals", "topics": [
      {"section": "1.1", "title": "Energy sources, property states and the first law", "reading": [2, 10, 14, 16, 18], "goal": "Choose a system boundary, identify a water state with a property table, and write the energy balance."},
      {"section": "1.2", "needs": ["1.1"], "title": "Second law and entropy", "reading": [22, 24, 25, 27], "goal": "Distinguish entropy transfer from entropy generation and check whether a proposed process is possible."},
      {"section": "2.1", "needs": ["1.2"], "title": "Steam plant, internal combustion engines and power cycles", "reading": [28, 30, 31, 33], "goal": "Label a cycle's states on a diagram and calculate the net work and thermal efficiency."},
      {"section": "2.2", "needs": ["1.2"], "title": "Refrigeration and psychrometrics", "reading": [34, 36, 37, 39], "goal": "Track the refrigeration cycle states and solve a moist-air process using the correct chart."},
      {"section": "3.1", "title": "Fluid statics and measurements", "reading": [43, 44, 53, 54], "goal": "Set a pressure datum and solve a manometer or fluid measurement problem with consistent units."},
      {"section": "3.2", "needs": ["3.1"], "title": "Pipe friction, pumps and other fluid machinery", "reading": [47, 49, 50, 51, 52], "goal": "Write the extended Bernoulli equation, then determine pipe losses or pump operating conditions."},
      {"section": "4.1", "needs": ["1.1"], "title": "Conduction, convection, radiation and insulation", "reading": [62, 64, 65, 66], "goal": "Draw the thermal resistance network and identify which heat-transfer modes and boundary temperatures apply."},
      {"section": "4.2", "needs": ["2.2", "3.2"], "title": "Property tables, Moody diagram and psychrometric chart (§4.2–4.8)", "reading": [10, 34, 37, 49], "goal": "Choose the appropriate property table or chart and justify any interpolation.", "noText": true}
    ]}
  ]
};
