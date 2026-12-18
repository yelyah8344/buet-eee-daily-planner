/* Offline models for Unit Converter, CODATA 2022 Constants, Resistor Colour Codes, E-Series Finder, and EEE Formula Library. */
(function () {
  "use strict";

  const SCALES = {
    p: 1e-12,
    n: 1e-9,
    u: 1e-6,
    "\u00b5": 1e-6,
    m: 1e-3,
    k: 1e3,
    M: 1e6,
    G: 1e9
  };

  const cleanZero = x => (Object.is(x, -0) || x === 0 ? 0 : x);

  function parseNumber(value, label) {
    const raw = String(value ?? "").trim();
    const match = raw.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)([pnu\u00b5mkMG]?)$/);
    if (!match) {
      throw new Error(label + " must be a finite number (optional suffix: p, n, u, m, k, M, G).");
    }
    const scale = match[2] ? SCALES[match[2]] : 1;
    const result = Number(match[1]) * scale;
    if (!Number.isFinite(result) || Math.abs(result) > 1e30) {
      throw new Error(label + " is outside the supported numeric range.");
    }
    return cleanZero(result);
  }

  function positiveNumber(value, label, max = 1e18) {
    const num = parseNumber(value, label);
    if (!(num > 0) || !Number.isFinite(1 / num) || num > max) {
      throw new Error(label + " must be greater than zero" + (max < 1e18 ? " and at most " + max : "") + ".");
    }
    return num;
  }

  function intInRange(value, min, max, label) {
    const num = parseNumber(value, label);
    if (!Number.isInteger(num) || num < min || num > max) {
      throw new Error(label + " must be an integer between " + min + " and " + max + ".");
    }
    return num;
  }

  function formatSiValue(value, unit) {
    const abs = Math.abs(value);
    if (abs === 0) return "0 " + unit;
    if (abs >= 1e9) return Number((value / 1e9).toPrecision(6)) + " G" + unit;
    if (abs >= 1e6) return Number((value / 1e6).toPrecision(6)) + " M" + unit;
    if (abs >= 1e3) return Number((value / 1e3).toPrecision(6)) + " k" + unit;
    if (abs >= 1) return Number(value.toPrecision(6)) + " " + unit;
    if (abs >= 1e-3) return Number((value * 1e3).toPrecision(6)) + " m" + unit;
    if (abs >= 1e-6) return Number((value * 1e6).toPrecision(6)) + " u" + unit;
    if (abs >= 1e-9) return Number((value * 1e9).toPrecision(6)) + " n" + unit;
    return Number((value * 1e12).toPrecision(6)) + " p" + unit;
  }

  // ── 1. Unit Converter (EEE and SI categories including temperature) ──

  const UNIT_CATEGORIES = Object.freeze({
    voltage: {
      label: "Voltage (Potential)",
      baseUnit: "V",
      units: [
        { id: "V", name: "Volt (V)", factor: 1 },
        { id: "mV", name: "Millivolt (mV)", factor: 1e-3 },
        { id: "uV", name: "Microvolt (uV)", factor: 1e-6 },
        { id: "nV", name: "Nanovolt (nV)", factor: 1e-9 },
        { id: "kV", name: "Kilovolt (kV)", factor: 1e3 },
        { id: "MV", name: "Megavolt (MV)", factor: 1e6 }
      ]
    },
    current: {
      label: "Electric Current",
      baseUnit: "A",
      units: [
        { id: "A", name: "Ampere (A)", factor: 1 },
        { id: "mA", name: "Milliampere (mA)", factor: 1e-3 },
        { id: "uA", name: "Microampere (uA)", factor: 1e-6 },
        { id: "nA", name: "Nanoampere (nA)", factor: 1e-9 },
        { id: "pA", name: "Picoampere (pA)", factor: 1e-12 },
        { id: "kA", name: "Kiloampere (kA)", factor: 1e3 }
      ]
    },
    resistance: {
      label: "Resistance / Impedance",
      baseUnit: "Ohm",
      units: [
        { id: "Ohm", name: "Ohm", factor: 1 },
        { id: "mOhm", name: "Milliohm (mOhm)", factor: 1e-3 },
        { id: "kOhm", name: "Kiloohm (kOhm)", factor: 1e3 },
        { id: "MOhm", name: "Megaohm (MOhm)", factor: 1e6 },
        { id: "GOhm", name: "Gigaohm (GOhm)", factor: 1e9 }
      ]
    },
    conductance: {
      label: "Conductance / Admittance",
      baseUnit: "S",
      units: [
        { id: "S", name: "Siemens (S)", factor: 1 },
        { id: "mS", name: "Millisiemens (mS)", factor: 1e-3 },
        { id: "uS", name: "Microsiemens (uS)", factor: 1e-6 },
        { id: "kS", name: "Kilosiemens (kS)", factor: 1e3 }
      ]
    },
    capacitance: {
      label: "Capacitance",
      baseUnit: "F",
      units: [
        { id: "F", name: "Farad (F)", factor: 1 },
        { id: "mF", name: "Millifarad (mF)", factor: 1e-3 },
        { id: "uF", name: "Microfarad (uF)", factor: 1e-6 },
        { id: "nF", name: "Nanofarad (nF)", factor: 1e-9 },
        { id: "pF", name: "Picofarad (pF)", factor: 1e-12 },
        { id: "fF", name: "Femtofarad (fF)", factor: 1e-15 }
      ]
    },
    inductance: {
      label: "Inductance",
      baseUnit: "H",
      units: [
        { id: "H", name: "Henry (H)", factor: 1 },
        { id: "mH", name: "Millihenry (mH)", factor: 1e-3 },
        { id: "uH", name: "Microhenry (uH)", factor: 1e-6 },
        { id: "nH", name: "Nanohenry (nH)", factor: 1e-9 },
        { id: "pH", name: "Picohenry (pH)", factor: 1e-12 }
      ]
    },
    frequency: {
      label: "Frequency / Angular Speed",
      baseUnit: "Hz",
      units: [
        { id: "Hz", name: "Hertz (Hz)", factor: 1 },
        { id: "mHz", name: "Millihertz (mHz)", factor: 1e-3 },
        { id: "kHz", name: "Kilohertz (kHz)", factor: 1e3 },
        { id: "MHz", name: "Megahertz (MHz)", factor: 1e6 },
        { id: "GHz", name: "Gigahertz (GHz)", factor: 1e9 },
        { id: "THz", name: "Terahertz (THz)", factor: 1e12 },
        { id: "rad/s", name: "Radians per second (rad/s)", factor: 1 / (2 * Math.PI) },
        { id: "RPM", name: "Revolutions per minute (RPM)", factor: 1 / 60 }
      ]
    },
    power: {
      label: "Power (incl. dBm / dBW)",
      baseUnit: "W",
      units: [
        { id: "W", name: "Watt (W)", toBase: v => v, fromBase: b => b },
        { id: "mW", name: "Milliwatt (mW)", toBase: v => v * 1e-3, fromBase: b => b * 1e3 },
        { id: "uW", name: "Microwatt (uW)", toBase: v => v * 1e-6, fromBase: b => b * 1e6 },
        { id: "kW", name: "Kilowatt (kW)", toBase: v => v * 1e3, fromBase: b => b * 1e-3 },
        { id: "MW", name: "Megawatt (MW)", toBase: v => v * 1e6, fromBase: b => b * 1e-6 },
        { id: "GW", name: "Gigawatt (GW)", toBase: v => v * 1e9, fromBase: b => b * 1e-9 },
        {
          id: "dBm",
          name: "Decibel-milliwatt (dBm)",
          toBase: v => {
            if (v < -300 || v > 300) throw new Error("dBm value must be between -300 and 300.");
            return 1e-3 * Math.pow(10, v / 10);
          },
          fromBase: b => (b > 0 ? 10 * Math.log10(b / 1e-3) : null)
        },
        {
          id: "dBW",
          name: "Decibel-watt (dBW)",
          toBase: v => {
            if (v < -300 || v > 300) throw new Error("dBW value must be between -300 and 300.");
            return Math.pow(10, v / 10);
          },
          fromBase: b => (b > 0 ? 10 * Math.log10(b) : null)
        },
        { id: "hp", name: "Mechanical horsepower (hp)", toBase: v => v * 745.6998715822702, fromBase: b => b / 745.6998715822702 },
        { id: "BTU/h", name: "BTU per hour (BTU/h)", toBase: v => v * 0.2930710701722222, fromBase: b => b / 0.2930710701722222 }
      ]
    },
    energy: {
      label: "Energy / Work",
      baseUnit: "J",
      units: [
        { id: "J", name: "Joule (J)", factor: 1 },
        { id: "mJ", name: "Millijoule (mJ)", factor: 1e-3 },
        { id: "kJ", name: "Kilojoule (kJ)", factor: 1e3 },
        { id: "MJ", name: "Megajoule (MJ)", factor: 1e6 },
        { id: "Wh", name: "Watt-hour (Wh)", factor: 3600 },
        { id: "kWh", name: "Kilowatt-hour (kWh)", factor: 3.6e6 },
        { id: "MWh", name: "Megawatt-hour (MWh)", factor: 3.6e9 },
        { id: "eV", name: "Electronvolt (eV)", factor: 1.602176634e-19 },
        { id: "keV", name: "Kiloelectronvolt (keV)", factor: 1.602176634e-16 },
        { id: "MeV", name: "Megaelectronvolt (MeV)", factor: 1.602176634e-13 },
        { id: "cal", name: "Calorie (thermochemical cal)", factor: 4.184 },
        { id: "kcal", name: "Kilocalorie (kcal)", factor: 4184 }
      ]
    },
    charge: {
      label: "Electric Charge",
      baseUnit: "C",
      units: [
        { id: "C", name: "Coulomb (C)", factor: 1 },
        { id: "mC", name: "Millicoulomb (mC)", factor: 1e-3 },
        { id: "uC", name: "Microcoulomb (uC)", factor: 1e-6 },
        { id: "nC", name: "Nanocoulomb (nC)", factor: 1e-9 },
        { id: "pC", name: "Picocoulomb (pC)", factor: 1e-12 },
        { id: "Ah", name: "Ampere-hour (Ah)", factor: 3600 },
        { id: "mAh", name: "Milliampere-hour (mAh)", factor: 3.6 },
        { id: "e", name: "Elementary charge (e)", factor: 1.602176634e-19 }
      ]
    },
    magnetic_flux: {
      label: "Magnetic Flux",
      baseUnit: "Wb",
      units: [
        { id: "Wb", name: "Weber (Wb)", factor: 1 },
        { id: "mWb", name: "Milliweber (mWb)", factor: 1e-3 },
        { id: "uWb", name: "Microweber (uWb)", factor: 1e-6 },
        { id: "Mx", name: "Maxwell (Mx)", factor: 1e-8 }
      ]
    },
    magnetic_flux_density: {
      label: "Magnetic Flux Density",
      baseUnit: "T",
      units: [
        { id: "T", name: "Tesla (T)", factor: 1 },
        { id: "mT", name: "Millitesla (mT)", factor: 1e-3 },
        { id: "uT", name: "Microtesla (uT)", factor: 1e-6 },
        { id: "G", name: "Gauss (G)", factor: 1e-4 }
      ]
    },
    magnetic_field: {
      label: "Magnetic Field Strength (H)",
      baseUnit: "A/m",
      units: [
        { id: "A/m", name: "Ampere per meter (A/m)", factor: 1 },
        { id: "kA/m", name: "Kiloampere per meter (kA/m)", factor: 1e3 },
        { id: "Oe", name: "Oersted (Oe)", factor: 1000 / (4 * Math.PI) }
      ]
    },
    length: {
      label: "Length / PCB Geometry",
      baseUnit: "m",
      units: [
        { id: "m", name: "Meter (m)", factor: 1 },
        { id: "km", name: "Kilometer (km)", factor: 1e3 },
        { id: "cm", name: "Centimeter (cm)", factor: 1e-2 },
        { id: "mm", name: "Millimeter (mm)", factor: 1e-3 },
        { id: "um", name: "Micrometer (um)", factor: 1e-6 },
        { id: "nm", name: "Nanometer (nm)", factor: 1e-9 },
        { id: "pm", name: "Picometer (pm)", factor: 1e-12 },
        { id: "mil", name: "Mil / thou (0.001 in)", factor: 2.54e-5 },
        { id: "in", name: "Inch (in)", factor: 0.0254 },
        { id: "ft", name: "Foot (ft)", factor: 0.3048 },
        { id: "mi", name: "Mile (mi)", factor: 1609.344 }
      ]
    },
    area: {
      label: "Area / Wire Cross-Section",
      baseUnit: "m^2",
      units: [
        { id: "m^2", name: "Square meter (m^2)", factor: 1 },
        { id: "cm^2", name: "Square centimeter (cm^2)", factor: 1e-4 },
        { id: "mm^2", name: "Square millimeter (mm^2)", factor: 1e-6 },
        { id: "um^2", name: "Square micrometer (um^2)", factor: 1e-12 },
        { id: "in^2", name: "Square inch (in^2)", factor: 0.0254 * 0.0254 },
        { id: "mil^2", name: "Square mil (mil^2)", factor: 2.54e-5 * 2.54e-5 },
        { id: "cmil", name: "Circular mil (cmil)", factor: (Math.PI / 4) * 2.54e-5 * 2.54e-5 }
      ]
    },
    time: {
      label: "Time",
      baseUnit: "s",
      units: [
        { id: "s", name: "Second (s)", factor: 1 },
        { id: "ms", name: "Millisecond (ms)", factor: 1e-3 },
        { id: "us", name: "Microsecond (us)", factor: 1e-6 },
        { id: "ns", name: "Nanosecond (ns)", factor: 1e-9 },
        { id: "ps", name: "Picosecond (ps)", factor: 1e-12 },
        { id: "min", name: "Minute (min)", factor: 60 },
        { id: "h", name: "Hour (h)", factor: 3600 },
        { id: "day", name: "Day (24 h)", factor: 86400 }
      ]
    },
    angle: {
      label: "Plane Angle",
      baseUnit: "rad",
      units: [
        { id: "deg", name: "Degree (deg)", factor: Math.PI / 180 },
        { id: "rad", name: "Radian (rad)", factor: 1 },
        { id: "mrad", name: "Milliradian (mrad)", factor: 1e-3 },
        { id: "arcmin", name: "Arcminute (')", factor: Math.PI / 10800 },
        { id: "arcsec", name: "Arcsecond (\")", factor: Math.PI / 648000 },
        { id: "rev", name: "Revolution (rev)", factor: 2 * Math.PI }
      ]
    },
    temperature: {
      label: "Temperature",
      baseUnit: "K",
      units: [
        { id: "C", name: "Celsius (degC)", toBase: v => v + 273.15, fromBase: k => k - 273.15 },
        { id: "K", name: "Kelvin (K)", toBase: v => v, fromBase: k => k },
        { id: "F", name: "Fahrenheit (degF)", toBase: v => (v - 32) * (5 / 9) + 273.15, fromBase: k => (k - 273.15) * (9 / 5) + 32 },
        { id: "R", name: "Rankine (degR)", toBase: v => v * (5 / 9), fromBase: k => k * (9 / 5) }
      ]
    },
    data_rate: {
      label: "Data Rate",
      baseUnit: "bps",
      units: [
        { id: "bps", name: "Bits per second (bps)", factor: 1 },
        { id: "kbps", name: "Kilobits per second (kbps)", factor: 1e3 },
        { id: "Mbps", name: "Megabits per second (Mbps)", factor: 1e6 },
        { id: "Gbps", name: "Gigabits per second (Gbps)", factor: 1e9 },
        { id: "B/s", name: "Bytes per second (B/s)", factor: 8 },
        { id: "kB/s", name: "Kilobytes per second (kB/s)", factor: 8e3 },
        { id: "MB/s", name: "Megabytes per second (MB/s)", factor: 8e6 }
      ]
    }
  });

  function convertUnit(params = {}) {
    const categoryKey = String(params.category ?? "voltage").trim();
    const cat = UNIT_CATEGORIES[categoryKey];
    if (!cat) {
      throw new Error("Choose a supported unit category.");
    }
    const inputValue = parseNumber(params.value ?? "1", "Input value");
    const fromId = String(params.fromUnit ?? cat.units[0].id).trim();
    const toId = String(params.toUnit ?? (cat.units[1] || cat.units[0]).id).trim();

    const fromDef = cat.units.find(u => u.id === fromId);
    const toDef = cat.units.find(u => u.id === toId);
    if (!fromDef || !toDef) {
      throw new Error("Choose valid source and target units for " + cat.label + ".");
    }

    const toBase = (u, v) => (u.toBase ? u.toBase(v) : v * u.factor);
    const fromBase = (u, b) => (u.fromBase ? u.fromBase(b) : b / u.factor);

    const baseValue = toBase(fromDef, inputValue);
    if (categoryKey === "temperature" && baseValue < -1e-12) {
      throw new Error("Temperature cannot be below absolute zero (0 K / -273.15 degC).");
    }
    const clampedBase = (categoryKey === "temperature" && baseValue < 0) ? 0 : baseValue;

    const result = fromBase(toDef, clampedBase);
    if (result === null || !Number.isFinite(result)) {
      throw new Error("Target unit " + toDef.id + " requires a strictly positive value.");
    }

    const allConversions = cat.units.map(u => {
      const converted = fromBase(u, clampedBase);
      return {
        unit: u.id,
        name: u.name,
        value: converted === null || !Number.isFinite(converted) ? null : cleanZero(converted)
      };
    });

    return {
      category: categoryKey,
      categoryLabel: cat.label,
      baseUnit: cat.baseUnit,
      inputValue,
      fromUnit: fromDef.id,
      toUnit: toDef.id,
      baseValue: cleanZero(clampedBase),
      result: cleanZero(result),
      allConversions
    };
  }

  // ── 2. Scientific Constants (CODATA 2022) ──

  const CODATA_2022_CONSTANTS = Object.freeze([
    { symbol: "c", name: "Speed of light in vacuum", value: 299792458, unit: "m/s", category: "Universal & SI", note: "Exact (SI defining constant)" },
    { symbol: "h", name: "Planck constant", value: 6.62607015e-34, unit: "J*s", category: "Quantum & Atomic", note: "Exact (SI defining constant)" },
    { symbol: "hbar", name: "Reduced Planck constant (h / 2pi)", value: 1.0545718176461565e-34, unit: "J*s", category: "Quantum & Atomic", note: "Exact expression h / (2*pi)" },
    { symbol: "e", name: "Elementary charge", value: 1.602176634e-19, unit: "C", category: "Electromagnetism", note: "Exact (SI defining constant)" },
    { symbol: "k_B", name: "Boltzmann constant", value: 1.380649e-23, unit: "J/K", category: "Thermodynamics", note: "Exact (SI defining constant)" },
    { symbol: "N_A", name: "Avogadro constant", value: 6.02214076e23, unit: "mol^-1", category: "Thermodynamics", note: "Exact (SI defining constant)" },
    { symbol: "K_cd", name: "Luminous efficacy of 540 THz radiation", value: 683, unit: "lm/W", category: "Universal & SI", note: "Exact (SI defining constant)" },
    { symbol: "Delta nu_Cs", name: "Caesium-133 hyperfine transition frequency", value: 9192631770, unit: "Hz", category: "Universal & SI", note: "Exact (SI defining constant)" },
    { symbol: "eps_0", name: "Vacuum electric permittivity", value: 8.8541878188e-12, unit: "F/m", category: "Electromagnetism", note: "CODATA 2022: +/- 1.4e-21 F/m" },
    { symbol: "mu_0", name: "Vacuum magnetic permeability", value: 1.25663706127e-6, unit: "N/A^2 (H/m)", category: "Electromagnetism", note: "CODATA 2022: +/- 2.0e-16 N/A^2" },
    { symbol: "Z_0", name: "Characteristic impedance of vacuum (mu_0 * c)", value: 376.730313412, unit: "Ohm", category: "Electromagnetism", note: "CODATA 2022: +/- 5.9e-8 Ohm" },
    { symbol: "k_e", name: "Coulomb constant (1 / (4*pi*eps_0))", value: 8.9875517862e9, unit: "N*m^2/C^2", category: "Electromagnetism", note: "Derived from CODATA 2022 eps_0" },
    { symbol: "alpha", name: "Fine-structure constant", value: 7.2973525643e-3, unit: "dimensionless", category: "Quantum & Atomic", note: "CODATA 2022: +/- 1.1e-12" },
    { symbol: "alpha^-1", name: "Inverse fine-structure constant", value: 137.035999177, unit: "dimensionless", category: "Quantum & Atomic", note: "CODATA 2022: +/- 2.1e-8" },
    { symbol: "m_e", name: "Electron mass", value: 9.1093837139e-31, unit: "kg", category: "Quantum & Atomic", note: "CODATA 2022: +/- 2.8e-40 kg" },
    { symbol: "m_p", name: "Proton mass", value: 1.67262192595e-27, unit: "kg", category: "Quantum & Atomic", note: "CODATA 2022: +/- 5.2e-37 kg" },
    { symbol: "m_n", name: "Neutron mass", value: 1.67492750056e-27, unit: "kg", category: "Quantum & Atomic", note: "CODATA 2022: +/- 8.5e-37 kg" },
    { symbol: "e/m_e", name: "Electron charge-to-mass quotient", value: 1.75882000838e11, unit: "C/kg", category: "Electromagnetism", note: "CODATA 2022: +/- 5.5e1 C/kg" },
    { symbol: "a_0", name: "Bohr radius", value: 5.29177210544e-11, unit: "m", category: "Quantum & Atomic", note: "CODATA 2022: +/- 8.2e-21 m" },
    { symbol: "R_inf", name: "Rydberg constant", value: 10973731.568157, unit: "m^-1", category: "Quantum & Atomic", note: "CODATA 2022: +/- 1.2e-5 m^-1" },
    { symbol: "lambda_C", name: "Compton wavelength of electron", value: 2.42631023538e-12, unit: "m", category: "Quantum & Atomic", note: "CODATA 2022: +/- 7.6e-22 m" },
    { symbol: "mu_B", name: "Bohr magneton (e*hbar / (2*m_e))", value: 9.2740100657e-24, unit: "J/T", category: "Electromagnetism", note: "CODATA 2022: +/- 2.9e-33 J/T" },
    { symbol: "Phi_0", name: "Magnetic flux quantum (h / (2*e))", value: 2.0678338484619295e-15, unit: "Wb", category: "Electromagnetism", note: "Exact ratio from SI h and e" },
    { symbol: "G_0", name: "Conductance quantum (2*e^2 / h)", value: 7.748091729863649e-5, unit: "S", category: "Electromagnetism", note: "Exact ratio from SI e and h" },
    { symbol: "K_J", name: "Josephson constant (2*e / h)", value: 4.835978484169836e14, unit: "Hz/V", category: "Electromagnetism", note: "Exact ratio from SI e and h" },
    { symbol: "R_K", name: "von Klitzing constant (h / e^2)", value: 25812.807459304513, unit: "Ohm", category: "Electromagnetism", note: "Exact ratio from SI h and e" },
    { symbol: "R", name: "Molar gas constant (N_A * k_B)", value: 8.31446261815324, unit: "J/(mol*K)", category: "Thermodynamics", note: "Exact product of SI N_A and k_B" },
    { symbol: "F", name: "Faraday constant (N_A * e)", value: 96485.33212331002, unit: "C/mol", category: "Thermodynamics", note: "Exact product of SI N_A and e" },
    { symbol: "sigma", name: "Stefan-Boltzmann constant", value: 5.6703744191844294e-8, unit: "W/(m^2*K^4)", category: "Thermodynamics", note: "Exact expression from k_B, h, c" },
    { symbol: "c_1", name: "First radiation constant (2*pi*h*c^2)", value: 3.7417718521927573e-16, unit: "W*m^2", category: "Thermodynamics", note: "Exact expression from h and c" },
    { symbol: "c_2", name: "Second radiation constant (h*c / k_B)", value: 0.014387768775039337, unit: "m*K", category: "Thermodynamics", note: "Exact expression from h, c, k_B" },
    { symbol: "V_T(300K)", name: "Thermal voltage at 300 K (k_B * 300 / e)", value: 0.02585199101165164, unit: "V", category: "Thermodynamics", note: "Exact ratio at T = 300 K" },
    { symbol: "1 eV", name: "Electronvolt in joules", value: 1.602176634e-19, unit: "J", category: "Quantum & Atomic", note: "Exact (numeric value of e)" },
    { symbol: "G", name: "Newtonian constant of gravitation", value: 6.67430e-11, unit: "m^3/(kg*s^2)", category: "Universal & SI", note: "CODATA 2022: +/- 1.5e-15" },
    { symbol: "g_n", name: "Standard acceleration of gravity", value: 9.80665, unit: "m/s^2", category: "Universal & SI", note: "Exact (conventional value)" }
  ]);

  function searchConstants(query = "", category = "all") {
    const q = String(query ?? "").trim();
    if (q.length > 100) {
      throw new Error("Search query must be 100 characters or fewer.");
    }
    const cat = String(category ?? "all").trim();
    const terms = q ? q.toLowerCase().split(/\s+/).filter(Boolean) : [];

    const items = CODATA_2022_CONSTANTS.filter(item => {
      if (cat && cat.toLowerCase() !== "all" && item.category.toLowerCase() !== cat.toLowerCase()) {
        return false;
      }
      if (!terms.length) return true;
      const haystack = (item.symbol + " " + item.name + " " + item.unit + " " + item.category + " " + item.note).toLowerCase();
      return terms.every(t => haystack.includes(t));
    });

    return {
      totalCount: CODATA_2022_CONSTANTS.length,
      matchCount: items.length,
      items
    };
  }

  // ── 3. Resistor Colour Code (4, 5, 6 band, both directions) ──

  const COLOUR_DEFS = Object.freeze({
    black: { label: "Black", hex: "#1f2937", digit: 0, mult: 1, tol: null, tempco: 250 },
    brown: { label: "Brown", hex: "#7c3f1d", digit: 1, mult: 10, tol: 1, tempco: 100 },
    red: { label: "Red", hex: "#c92a2a", digit: 2, mult: 100, tol: 2, tempco: 50 },
    orange: { label: "Orange", hex: "#e8590c", digit: 3, mult: 1e3, tol: null, tempco: 15 },
    yellow: { label: "Yellow", hex: "#eab308", digit: 4, mult: 1e4, tol: null, tempco: 25 },
    green: { label: "Green", hex: "#2b8a3e", digit: 5, mult: 1e5, tol: 0.5, tempco: 20 },
    blue: { label: "Blue", hex: "#1d4ed8", digit: 6, mult: 1e6, tol: 0.25, tempco: 10 },
    violet: { label: "Violet", hex: "#7c3aed", digit: 7, mult: 1e7, tol: 0.1, tempco: 5 },
    grey: { label: "Grey", hex: "#6b7280", digit: 8, mult: 1e8, tol: 0.05, tempco: 1 },
    white: { label: "White", hex: "#f3f4f6", digit: 9, mult: 1e9, tol: null, tempco: null },
    gold: { label: "Gold", hex: "#d4af37", digit: null, mult: 0.1, tol: 5, tempco: null },
    silver: { label: "Silver", hex: "#cbd5e1", digit: null, mult: 0.01, tol: 10, tempco: null }
  });

  function normColour(name, role) {
    let key = String(name ?? "").trim().toLowerCase();
    if (key === "gray") key = "grey";
    const def = COLOUR_DEFS[key];
    if (!def) {
      throw new Error("Unknown colour \"" + name + "\" for " + role + ".");
    }
    return { key, ...def };
  }

  function decodeResistor(params = {}) {
    const bands = intInRange(params.bands ?? "4", 4, 6, "Band count");
    const c1 = normColour(params.band1 ?? "yellow", "Band 1");
    const c2 = normColour(params.band2 ?? "violet", "Band 2");
    if (c1.digit === null || c1.digit === 0) {
      throw new Error("Band 1 must be a significant digit from brown (1) to white (9).");
    }
    if (c2.digit === null) {
      throw new Error("Band 2 must be a digit colour from black (0) to white (9).");
    }

    let sigValue;
    const bandEntries = [
      { role: "Band 1 (1st digit)", colour: c1.label, hex: c1.hex, meaning: String(c1.digit) },
      { role: "Band 2 (2nd digit)", colour: c2.label, hex: c2.hex, meaning: String(c2.digit) }
    ];

    if (bands === 4) {
      sigValue = c1.digit * 10 + c2.digit;
    } else {
      const c3 = normColour(params.band3 ?? "black", "Band 3");
      if (c3.digit === null) {
        throw new Error("Band 3 must be a digit colour from black (0) to white (9).");
      }
      sigValue = c1.digit * 100 + c2.digit * 10 + c3.digit;
      bandEntries.push({ role: "Band 3 (3rd digit)", colour: c3.label, hex: c3.hex, meaning: String(c3.digit) });
    }

    const multC = normColour(params.multiplier ?? (bands === 4 ? "red" : "brown"), "Multiplier");
    if (multC.mult === null) {
      throw new Error("Invalid multiplier band colour.");
    }
    bandEntries.push({ role: "Multiplier", colour: multC.label, hex: multC.hex, meaning: "x " + multC.mult });

    const tolC = normColour(params.tolerance ?? (bands === 4 ? "gold" : "brown"), "Tolerance");
    if (tolC.tol === null) {
      throw new Error("Tolerance band must be brown, red, green, blue, violet, grey, gold, or silver.");
    }
    bandEntries.push({ role: "Tolerance", colour: tolC.label, hex: tolC.hex, meaning: "+/- " + tolC.tol + "%" });

    let tempcoPpm = null;
    if (bands === 6) {
      const tcC = normColour(params.tempco ?? "brown", "Temperature coefficient");
      if (tcC.tempco === null) {
        throw new Error("Temperature coefficient band must be black, brown, red, orange, yellow, green, blue, violet, or grey.");
      }
      tempcoPpm = tcC.tempco;
      bandEntries.push({ role: "Tempco (TCR)", colour: tcC.label, hex: tcC.hex, meaning: tempcoPpm + " ppm/K" });
    }

    const resistanceOhms = cleanZero(sigValue * multC.mult);
    const minOhms = cleanZero(resistanceOhms * (1 - tolC.tol / 100));
    const maxOhms = cleanZero(resistanceOhms * (1 + tolC.tol / 100));

    return {
      direction: "decode",
      bands,
      resistanceOhms,
      formattedResistance: formatSiValue(resistanceOhms, "Ohm"),
      tolerancePct: tolC.tol,
      minOhms,
      maxOhms,
      tempcoPpm,
      bandEntries
    };
  }

  function encodeResistor(params = {}) {
    const bands = intInRange(params.bands ?? "4", 4, 6, "Band count");
    const resistance = positiveNumber(params.resistance ?? "4.7k", "Resistance (Ohm)", 9.99e11);
    const tolInput = parseNumber(params.tolerancePct ?? (bands === 4 ? "5" : "1"), "Tolerance (%)");

    const tolEntry = Object.entries(COLOUR_DEFS).find(([, def]) => def.tol === tolInput);
    if (!tolEntry) {
      throw new Error("Tolerance must match a standard band: 10, 5, 2, 1, 0.5, 0.25, 0.1, or 0.05%.");
    }

    let tcEntry = null;
    if (bands === 6) {
      const tcInput = parseNumber(params.tempcoPpm ?? "100", "Temperature coefficient (ppm/K)");
      tcEntry = Object.entries(COLOUR_DEFS).find(([, def]) => def.tempco === tcInput);
      if (!tcEntry) {
        throw new Error("Temperature coefficient must be 250, 100, 50, 25, 20, 15, 10, 5, or 1 ppm/K.");
      }
    }

    const minR = bands === 4 ? 0.1 : 1;
    const maxR = bands === 4 ? 99e9 : 999e9;
    if (resistance < minR * (1 - 1e-9) || resistance > maxR * (1 + 1e-9)) {
      throw new Error("For " + bands + "-band encoding, resistance must be between " + minR + " Ohm and " + formatSiValue(maxR, "Ohm") + ".");
    }

    const numDigits = bands === 4 ? 2 : 3;
    const minSig = bands === 4 ? 10 : 100;
    const maxSig = bands === 4 ? 99 : 999;

    const rawExp = Math.floor(Math.log10(resistance)) - (numDigits - 1);
    let exp = Math.max(-2, Math.min(9, rawExp));
    let sig = Math.round(resistance / Math.pow(10, exp));
    if (sig > maxSig) {
      sig = minSig;
      exp += 1;
    } else if (sig < minSig && exp > -2) {
      exp -= 1;
      sig = Math.round(resistance / Math.pow(10, exp));
    }
    if (exp < -2 || exp > 9 || sig < minSig || sig > maxSig) {
      throw new Error("Resistance is outside the encodable multiplier range (0.01 to 1 G).");
    }

    const multVal = Math.pow(10, exp);
    const multEntry = Object.entries(COLOUR_DEFS).find(([, def]) => def.mult !== null && Math.abs(def.mult - multVal) <= 1e-9 * multVal);
    if (!multEntry) {
      throw new Error("No standard multiplier band matches this resistance.");
    }

    const digitChars = String(sig).split("").map(Number);
    const digitMap = [];
    for (const [key, def] of Object.entries(COLOUR_DEFS)) {
      if (def.digit !== null) digitMap[def.digit] = { key, ...def };
    }

    const bandEntries = digitChars.map((d, idx) => ({
      role: "Band " + (idx + 1) + " (" + (idx === 0 ? "1st" : idx === 1 ? "2nd" : "3rd") + " digit)",
      colour: digitMap[d].label,
      hex: digitMap[d].hex,
      meaning: String(d)
    }));
    bandEntries.push({
      role: "Multiplier",
      colour: multEntry[1].label,
      hex: multEntry[1].hex,
      meaning: "x " + multEntry[1].mult
    });
    bandEntries.push({
      role: "Tolerance",
      colour: tolEntry[1].label,
      hex: tolEntry[1].hex,
      meaning: "+/- " + tolEntry[1].tol + "%"
    });
    if (tcEntry) {
      bandEntries.push({
        role: "Tempco (TCR)",
        colour: tcEntry[1].label,
        hex: tcEntry[1].hex,
        meaning: tcEntry[1].tempco + " ppm/K"
      });
    }

    const encodedOhms = cleanZero(sig * multEntry[1].mult);
    const quantizationErrorPct = cleanZero(((encodedOhms - resistance) / resistance) * 100);

    return {
      direction: "encode",
      bands,
      exactInputOhms: resistance,
      encodedOhms,
      formattedResistance: formatSiValue(encodedOhms, "Ohm"),
      quantizationErrorPct,
      tolerancePct: tolEntry[1].tol,
      tempcoPpm: tcEntry ? tcEntry[1].tempco : null,
      bandEntries
    };
  }

  // ── 4. E12 / E24 / E96 Nearest Value & Voltage Divider Pair Finder ──

  const E_SERIES = Object.freeze({
    E12: Object.freeze([1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2]),
    E24: Object.freeze([
      1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0,
      3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1
    ]),
    E96: Object.freeze([
      1.00, 1.02, 1.05, 1.07, 1.10, 1.13, 1.15, 1.18, 1.21, 1.24, 1.27, 1.30,
      1.33, 1.37, 1.40, 1.43, 1.47, 1.50, 1.54, 1.58, 1.62, 1.65, 1.69, 1.74,
      1.78, 1.82, 1.87, 1.91, 1.96, 2.00, 2.05, 2.10, 2.15, 2.21, 2.26, 2.32,
      2.37, 2.43, 2.49, 2.55, 2.61, 2.67, 2.74, 2.80, 2.87, 2.94, 3.01, 3.09,
      3.16, 3.24, 3.32, 3.40, 3.48, 3.57, 3.65, 3.74, 3.83, 3.92, 4.02, 4.12,
      4.22, 4.32, 4.42, 4.53, 4.64, 4.75, 4.87, 4.99, 5.11, 5.23, 5.36, 5.49,
      5.62, 5.76, 5.90, 6.04, 6.19, 6.34, 6.49, 6.65, 6.81, 6.98, 7.15, 7.32,
      7.50, 7.68, 7.87, 8.06, 8.25, 8.45, 8.66, 8.87, 9.09, 9.31, 9.53, 9.76
    ])
  });

  function resolveSeries(seriesName) {
    const key = String(seriesName ?? "E24").trim().toUpperCase();
    const list = E_SERIES[key];
    if (!list) {
      throw new Error("Choose resistor series E12, E24, or E96.");
    }
    return { key, list };
  }

  function nearestEValue(params = {}) {
    const { key, list } = resolveSeries(params.series);
    const target = positiveNumber(params.target ?? "4.85k", "Target resistance (Ohm)", 1e12);
    if (target < 1e-6) {
      throw new Error("Target resistance must be at least 1 uOhm.");
    }

    const baseExp = Math.floor(Math.log10(target));
    const candidates = [];
    for (let exp = baseExp - 1; exp <= baseExp + 1; exp++) {
      const mult = Math.pow(10, exp);
      for (const m of list) {
        candidates.push(Number((m * mult).toPrecision(12)));
      }
    }
    candidates.sort((a, b) => a - b);

    let best = candidates[0];
    let bestDiff = Math.abs(best - target);
    let lower = null;
    let upper = null;

    for (const val of candidates) {
      const diff = Math.abs(val - target);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = val;
      }
      if (val <= target) lower = val;
      if (upper === null && val >= target) upper = val;
    }

    const errorOhms = cleanZero(best - target);
    const errorPct = cleanZero((errorOhms / target) * 100);

    return {
      series: key,
      target,
      nearest: best,
      formattedNearest: formatSiValue(best, "Ohm"),
      lowerNeighbor: lower,
      upperNeighbor: upper,
      errorOhms,
      errorPct
    };
  }

  function dividerPairs(params = {}) {
    const { key, list } = resolveSeries(params.series);
    const vin = positiveNumber(params.vin ?? "5", "Input voltage Vin (V)", 1e6);
    const vout = positiveNumber(params.vout ?? "3.3", "Target output voltage Vout (V)", 1e6);
    if (!(vout < vin)) {
      throw new Error("Target output voltage Vout must be strictly less than Vin.");
    }
    const minR = positiveNumber(params.minR ?? "1k", "Minimum resistor R_min (Ohm)", 1e12);
    const maxR = positiveNumber(params.maxR ?? "100k", "Maximum resistor R_max (Ohm)", 1e12);
    if (maxR < minR) {
      throw new Error("Maximum resistor R_max must be at least R_min.");
    }
    if (maxR / minR > 1e8) {
      throw new Error("Keep R_max / R_min within 8 decades (up to 10^8).");
    }
    const topN = intInRange(params.topN ?? "8", 1, 20, "Result count");

    const minExp = Math.floor(Math.log10(minR));
    const maxExp = Math.floor(Math.log10(maxR));
    const resistors = [];
    for (let exp = minExp; exp <= maxExp; exp++) {
      const mult = Math.pow(10, exp);
      for (const m of list) {
        const val = Number((m * mult).toPrecision(12));
        if (val >= minR * (1 - 1e-12) && val <= maxR * (1 + 1e-12)) {
          resistors.push(val);
        }
      }
    }
    resistors.sort((a, b) => a - b);
    if (!resistors.length) {
      throw new Error("No standard " + key + " values fall between " + minR + " and " + maxR + " Ohm.");
    }

    const ratioR1OverR2 = vin / vout - 1;
    const idealCenter = Math.sqrt(minR * maxR);
    const seen = new Set();
    const pairs = [];

    for (const r2 of resistors) {
      const idealR1 = r2 * ratioR1OverR2;
      let lo = 0;
      let hi = resistors.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (resistors[mid] < idealR1) lo = mid + 1;
        else hi = mid;
      }
      const indices = lo > 0 ? [lo - 1, lo] : [lo];
      for (const idx of indices) {
        const r1 = resistors[idx];
        const pairKey = r1 + "|" + r2;
        if (seen.has(pairKey)) continue;
        seen.add(pairKey);
        const actualVout = vin * (r2 / (r1 + r2));
        const errorV = cleanZero(actualVout - vout);
        const errorPct = cleanZero((errorV / vout) * 100);
        const totalR = r1 + r2;
        const currentMa = (vin / totalR) * 1000;
        const powerMw = (vin * vin / totalR) * 1000;
        pairs.push({
          r1,
          r2,
          formattedR1: formatSiValue(r1, "Ohm"),
          formattedR2: formatSiValue(r2, "Ohm"),
          vout: actualVout,
          errorV,
          errorPct,
          totalR,
          currentMa,
          powerMw,
          centerScore: Math.abs(Math.log10(totalR / (2 * idealCenter)))
        });
      }
    }

    pairs.sort((a, b) => {
      const diffErr = Math.abs(a.errorPct) - Math.abs(b.errorPct);
      if (Math.abs(diffErr) > 1e-9) return diffErr;
      return a.centerScore - b.centerScore;
    });

    return {
      series: key,
      vin,
      targetVout: vout,
      minR,
      maxR,
      candidateCount: resistors.length,
      pairs: pairs.slice(0, topN)
    };
  }

  // ── 5. Searchable EEE Formula Library (64 standard formulas across 8 subjects) ──

  const FORMULAS = Object.freeze([
    // 1. DC & AC Circuits (8)
    { id: "ckt-ohm", subject: "DC & AC Circuits", name: "Ohm's Law and DC Power", expression: "V = I * R; P = V * I = I^2 * R = V^2 / R", variables: "V (V), I (A), R (Ohm), P (W)", notes: "Linear resistive element", tags: "dc power resistance" },
    { id: "ckt-vdiv", subject: "DC & AC Circuits", name: "Voltage Divider", expression: "Vout = Vin * R2 / (R1 + R2)", variables: "Vin, Vout (V), R1, R2 (Ohm)", notes: "Unloaded series divider", tags: "divider ratio" },
    { id: "ckt-idiv", subject: "DC & AC Circuits", name: "Current Divider", expression: "I1 = Itot * R2 / (R1 + R2)", variables: "I1, Itot (A), R1, R2 (Ohm)", notes: "Two-branch parallel divider", tags: "parallel current" },
    { id: "ckt-cap", subject: "DC & AC Circuits", name: "Capacitor Series and Parallel", expression: "C_ser = 1 / sum(1/Ci); C_par = sum(Ci); I = C * dV/dt", variables: "C (F), I (A), V (V)", notes: "Dual of resistor combination rules", tags: "capacitance energy" },
    { id: "ckt-rc", subject: "DC & AC Circuits", name: "First-Order RC Transient", expression: "tau = R * C; v(t) = v_inf + (v0 - v_inf) * exp(-t / tau)", variables: "tau (s), R (Ohm), C (F), v (V)", notes: "Step/natural response of RC network", tags: "time constant step" },
    { id: "ckt-rl", subject: "DC & AC Circuits", name: "First-Order RL Transient", expression: "tau = L / R; i(t) = i_inf + (i0 - i_inf) * exp(-t / tau)", variables: "tau (s), L (H), R (Ohm), i (A)", notes: "Step/natural response of RL network", tags: "inductor time constant" },
    { id: "ckt-rlc", subject: "DC & AC Circuits", name: "Series RLC Resonance and Q", expression: "f0 = 1 / (2*pi*sqrt(L*C)); Q = (1/R) * sqrt(L/C); BW = f0 / Q", variables: "f0, BW (Hz), L (H), C (F), R (Ohm)", notes: "Resonant frequency and selectivity", tags: "resonance bandwidth quality" },
    { id: "ckt-acpow", subject: "DC & AC Circuits", name: "AC Complex, Active and Reactive Power", expression: "S = V_rms * conj(I_rms) = P + j*Q; P = |V||I|*cos(theta); Q = |V||I|*sin(theta)", variables: "S (VA), P (W), Q (VAR), theta (rad)", notes: "theta = angle(V) - angle(I)", tags: "phasor power factor" },

    // 2. Analog Electronics & Op-Amps (8)
    { id: "ana-shockley", subject: "Analog Electronics & Op-Amps", name: "Shockley Diode Equation", expression: "Id = Is * (exp(Vd / (n * Vt)) - 1)", variables: "Id, Is (A), Vd, Vt (V), n (1..2)", notes: "Vt = kT/q approx 25.85 mV at 300 K", tags: "pn diode exponential" },
    { id: "ana-rd", subject: "Analog Electronics & Op-Amps", name: "Diode Small-Signal Resistance", expression: "rd = n * Vt / (Id + Is)", variables: "rd (Ohm), Vt (V), Id, Is (A)", notes: "Dynamic slope around DC Q-point", tags: "dynamic resistance ac" },
    { id: "ana-bjt", subject: "Analog Electronics & Op-Amps", name: "BJT Active Region and Small-Signal", expression: "Ic = beta * Ib; gm = Ic / Vt; r_pi = beta / gm; ro = Va / Ic", variables: "Ic, Ib (A), gm (A/V), r_pi, ro (Ohm)", notes: "Hybrid-pi parameters in forward active", tags: "hybrid pi transistor" },
    { id: "ana-mos", subject: "Analog Electronics & Op-Amps", name: "MOSFET Saturation Current and gm", expression: "Id = 0.5 * kn * (Vgs - Vtn)^2 * (1 + lambda*Vds); gm = sqrt(2 * kn * Id)", variables: "Id (A), kn (A/V^2), Vgs, Vtn (V), gm (A/V)", notes: "kn = mu_n * Cox * (W/L)", tags: "nmos overdrive" },
    { id: "ana-inv", subject: "Analog Electronics & Op-Amps", name: "Inverting Op-Amp Gain", expression: "Av = Vout / Vin = -Rf / Rin; Zin = Rin", variables: "Av (V/V), Rf, Rin (Ohm)", notes: "Ideal op-amp virtual ground at v-", tags: "opamp inverting" },
    { id: "ana-noninv", subject: "Analog Electronics & Op-Amps", name: "Non-Inverting Op-Amp Gain", expression: "Av = Vout / Vin = 1 + Rf / R1; beta = R1 / (R1 + Rf)", variables: "Av (V/V), Rf, R1 (Ohm), beta", notes: "Ideal infinite input impedance", tags: "opamp feedback" },
    { id: "ana-rcfilt", subject: "Analog Electronics & Op-Amps", name: "First-Order RC Cutoff Frequency", expression: "fc = 1 / (2 * pi * R * C); wc = 1 / (R * C)", variables: "fc (Hz), wc (rad/s), R (Ohm), C (F)", notes: "-3 dB half-power corner frequency", tags: "lowpass highpass filter" },
    { id: "ana-gbp", subject: "Analog Electronics & Op-Amps", name: "Gain-Bandwidth Product", expression: "GBP = |Av_dc| * f_-3dB = f_T", variables: "GBP, f_T, f_-3dB (Hz)", notes: "Single-pole dominant compensation", tags: "bandwidth opamp" },

    // 3. Signals, Systems & DSP (8)
    { id: "sig-conv", subject: "Signals, Systems & DSP", name: "Discrete-Time Linear Convolution", expression: "y[n] = sum_{k=-inf}^{inf} x[k] * h[n - k]", variables: "x[n], h[n], y[n]", notes: "Output length Lx + Lh - 1 for finite sequences", tags: "lti impulse response" },
    { id: "sig-dft", subject: "Signals, Systems & DSP", name: "Discrete Fourier Transform (DFT / IDFT)", expression: "X[k] = sum_{n=0}^{N-1} x[n] * exp(-j*2*pi*k*n/N); x[n] = (1/N) * sum X[k]*exp(+j*2*pi*k*n/N)", variables: "N samples, k frequency bin", notes: "Bin frequency f_k = k * fs / N", tags: "fft spectrum" },
    { id: "sig-parseval", subject: "Signals, Systems & DSP", name: "Parseval's Theorem (Discrete)", expression: "sum_{n=0}^{N-1} |x[n]|^2 = (1/N) * sum_{k=0}^{N-1} |X[k]|^2", variables: "x[n], X[k], N", notes: "Energy conservation between time and frequency", tags: "energy spectrum" },
    { id: "sig-nyquist", subject: "Signals, Systems & DSP", name: "Nyquist Sampling and Aliasing", expression: "fs >= 2 * f_max; f_alias = |f0 - round(f0 / fs) * fs|", variables: "fs, f0, f_alias (Hz)", notes: "Nyquist frequency is fs / 2", tags: "sampling folding" },
    { id: "sig-ctft", subject: "Signals, Systems & DSP", name: "Continuous-Time Fourier Transform", expression: "X(jw) = integral_{-inf}^{inf} x(t) * exp(-j*w*t) dt", variables: "w (rad/s), t (s)", notes: "Spectrum of aperiodic finite-energy signal", tags: "fourier integral" },
    { id: "sig-laplace", subject: "Signals, Systems & DSP", name: "Unilateral Laplace Transform", expression: "X(s) = integral_{0-}^{inf} x(t) * exp(-s*t) dt; s = sigma + j*w", variables: "s (1/s), t (s)", notes: "Differentiation: L{x'(t)} = s*X(s) - x(0-)", tags: "s-domain transfer" },
    { id: "sig-z", subject: "Signals, Systems & DSP", name: "Bilateral Z-Transform", expression: "X(z) = sum_{n=-inf}^{inf} x[n] * z^(-n)", variables: "z complex, n integer", notes: "Unit circle z = exp(j*omega) yields DTFT", tags: "discrete poles zeros" },
    { id: "sig-sinc", subject: "Signals, Systems & DSP", name: "Windowed-Sinc Ideal Low-Pass FIR", expression: "hd[n] = sin(wc * (n - M/2)) / (pi * (n - M/2)), hd[M/2] = wc / pi", variables: "wc = 2*pi*fc/fs (rad/sample), M = N - 1", notes: "Multiply by window w[n] for linear-phase FIR", tags: "fir filter hamming hann" },

    // 4. Control Systems (8)
    { id: "ctl-cl", subject: "Control Systems", name: "Closed-Loop Transfer Function", expression: "T(s) = G(s) / (1 + G(s) * H(s))", variables: "G(s) forward, H(s) feedback", notes: "Negative feedback characteristic eq: 1 + G(s)H(s) = 0", tags: "feedback block diagram" },
    { id: "ctl-2nd", subject: "Control Systems", name: "Standard Second-Order System", expression: "T(s) = K * wn^2 / (s^2 + 2*zeta*wn*s + wn^2)", variables: "K DC gain, wn (rad/s), zeta damping", notes: "Poles at -zeta*wn +/- j*wn*sqrt(1 - zeta^2) for zeta < 1", tags: "underdamped poles" },
    { id: "ctl-os", subject: "Control Systems", name: "Percent Overshoot (%OS)", expression: "%OS = 100 * exp(-pi * zeta / sqrt(1 - zeta^2))", variables: "zeta (0 <= zeta < 1)", notes: "Depends only on damping ratio zeta", tags: "step response transient" },
    { id: "ctl-tp", subject: "Control Systems", name: "Peak Time (Tp)", expression: "Tp = pi / (wn * sqrt(1 - zeta^2)) = pi / wd", variables: "Tp (s), wn, wd (rad/s)", notes: "First peak of underdamped step response", tags: "step response" },
    { id: "ctl-ts", subject: "Control Systems", name: "Settling Time (2% Criterion)", expression: "Ts approx 4 / (zeta * wn)", variables: "Ts (s), zeta, wn (rad/s)", notes: "Within +/- 2% of steady-state value", tags: "envelope decay" },
    { id: "ctl-kp", subject: "Control Systems", name: "Position Error Constant and Step Error", expression: "Kp = lim_{s->0} G(s); e_ss(step) = 1 / (1 + Kp)", variables: "Kp, e_ss (unity feedback)", notes: "Zero steady-state step error for Type >= 1", tags: "steady state error" },
    { id: "ctl-kv", subject: "Control Systems", name: "Velocity and Acceleration Error Constants", expression: "Kv = lim_{s->0} s*G(s); e_ss(ramp) = 1/Kv; Ka = lim_{s->0} s^2*G(s)", variables: "Kv (1/s), Ka (1/s^2)", notes: "Ramp and parabolic tracking errors", tags: "type number error" },
    { id: "ctl-pid", subject: "Control Systems", name: "Ideal PID Controller", expression: "C(s) = Kp + Ki / s + Kd * s", variables: "Kp, Ki (1/s), Kd (s)", notes: "Proportional-Integral-Derivative compensator", tags: "pid tuning" },

    // 5. Power Systems & Electrical Machines (8)
    { id: "pwr-3ph", subject: "Power Systems & Electrical Machines", name: "Balanced Three-Phase Power", expression: "S = sqrt(3)*V_LL*I_L; P = S*cos(phi); Q = S*sin(phi)", variables: "V_LL (V RMS), I_L (A RMS), S (VA), P (W), Q (VAR)", notes: "Valid for both balanced Wye and Delta loads", tags: "three phase wye delta" },
    { id: "pwr-pu", subject: "Power Systems & Electrical Machines", name: "Per-Unit Base and Change of Base", expression: "Z_base = V_base^2 / S_base; Z_new = Z_old * (S_new/S_old) * (V_old/V_new)^2", variables: "V_base (V_LL), S_base (3-ph VA), Z (Ohm)", notes: "Same formula for single-phase V_1ph and S_1ph", tags: "per unit impedance" },
    { id: "pwr-xfmr", subject: "Power Systems & Electrical Machines", name: "Ideal Transformer Turns and Impedance", expression: "a = N1 / N2 = V1 / V2 = I2 / I1; Z1' = a^2 * Z2", variables: "a turns ratio, V (V), I (A), Z (Ohm)", notes: "Impedance referred from secondary to primary", tags: "transformer turns ratio" },
    { id: "pwr-vr", subject: "Power Systems & Electrical Machines", name: "Transformer Voltage Regulation", expression: "VR(%) = ((|V1/a| - |V2,fl|) / |V2,fl|) * 100", variables: "V1/a no-load referred V2, V2,fl full-load V2", notes: "Can be negative for capacitive leading loads", tags: "regulation efficiency" },
    { id: "pwr-nsync", subject: "Power Systems & Electrical Machines", name: "Synchronous Speed", expression: "n_sync = 120 * f / P (RPM); omega_s = 2*pi*n_sync / 60", variables: "f (Hz), P poles (even), n_sync (RPM)", notes: "50 Hz 4-pole = 1500 RPM; 60 Hz 4-pole = 1800 RPM", tags: "motor generator poles" },
    { id: "pwr-slip", subject: "Power Systems & Electrical Machines", name: "Induction Motor Slip and Rotor Frequency", expression: "s = (n_sync - n_m) / n_sync; f_r = s * f; P_conv = (1 - s) * P_ag", variables: "s slip, n_m (RPM), P_ag air-gap power (W)", notes: "Motoring for 0 < s <= 1", tags: "induction torque" },
    { id: "pwr-pdelta", subject: "Power Systems & Electrical Machines", name: "Round-Rotor Synchronous Power-Angle", expression: "P_3ph = 3 * (|Ef| * |Vph| / Xs) * sin(delta)", variables: "Ef, Vph (V/ph), Xs (Ohm), delta (rad)", notes: "Neglects armature resistance Ra; max at delta = 90 deg", tags: "synchronous generator pullout" },
    { id: "pwr-pfc", subject: "Power Systems & Electrical Machines", name: "Power Factor Correction Shunt Bank", expression: "Qc = P * (tan(phi_old) - tan(phi_new)); C_Y = Qc / (2*pi*f*V_LL^2)", variables: "P (W), Qc (VAR), C_Y (F/ph), C_Delta = C_Y / 3", notes: "Reduces line current and feeder I^2*R losses", tags: "capacitor bank kVAR" },

    // 6. Communication & Information Theory (8)
    { id: "com-am", subject: "Communication & Information Theory", name: "AM Modulation Index and Efficiency", expression: "mu = Am / Ac; eta = mu^2 / (2 + mu^2); BW = 2 * fm", variables: "mu index, eta efficiency, fm message freq (Hz)", notes: "DSB-LC max efficiency is 33.3% at mu = 1", tags: "amplitude modulation" },
    { id: "com-fm", subject: "Communication & Information Theory", name: "FM Carson Bandwidth Rule", expression: "beta = delta_f / fm; BW_Carson = 2 * (delta_f + fm) = 2 * (beta + 1) * fm", variables: "delta_f peak deviation (Hz), fm (Hz), beta", notes: "98%+ power inside Carson bandwidth", tags: "frequency modulation" },
    { id: "com-bpsk", subject: "Communication & Information Theory", name: "Coherent BPSK / Gray QPSK BER", expression: "BER = Q(sqrt(2 * Eb / N0))", variables: "Eb/N0 linear ratio, Q(x) = 0.5*erfc(x/sqrt(2))", notes: "AWGN channel with matched-filter detection", tags: "error probability constellation" },
    { id: "com-fsk", subject: "Communication & Information Theory", name: "Non-Coherent BFSK and DBPSK BER", expression: "BER_BFSK_nc = 0.5*exp(-Eb/(2*N0)); BER_DPSK = 0.5*exp(-Eb/N0)", variables: "Eb/N0 linear ratio", notes: "Orthogonal FSK vs differential PSK in AWGN", tags: "ber awgn" },
    { id: "com-shannon", subject: "Communication & Information Theory", name: "Shannon-Hartley Channel Capacity", expression: "C = B * log2(1 + SNR)", variables: "C (bps), B bandwidth (Hz), SNR linear (S/N)", notes: "Ultimate Shannon limit Eb/N0 >= ln(2) = -1.59 dB", tags: "capacity spectral efficiency" },
    { id: "com-entropy", subject: "Communication & Information Theory", name: "Discrete Source Entropy", expression: "H(X) = -sum_i p_i * log2(p_i)", variables: "p_i symbol probabilities, H(X) (bits/symbol)", notes: "Lower bound on average lossless codeword length", tags: "huffman source coding" },
    { id: "com-bsc", subject: "Communication & Information Theory", name: "Binary Symmetric Channel Capacity", expression: "C = 1 - H2(p) = 1 + p*log2(p) + (1 - p)*log2(1 - p)", variables: "p crossover probability, C (bits/channel use)", notes: "Achieved at equiprobable inputs P(X=0)=P(X=1)=0.5", tags: "bsc mutual information" },
    { id: "com-friis", subject: "Communication & Information Theory", name: "Friis Free-Space Transmission Equation", expression: "Pr / Pt = Gt * Gr * (lambda / (4 * pi * d))^2", variables: "Pt, Pr (W), Gt, Gr linear gains, lambda, d (m)", notes: "Far-field line-of-sight free-space path loss", tags: "link budget antenna" },

    // 7. Electromagnetics & Transmission Lines (8)
    { id: "em-coulomb", subject: "Electromagnetics & Transmission Lines", name: "Point Charge Electric Field and Potential", expression: "E = Q / (4*pi*eps*r^2) r_hat; V = Q / (4*pi*eps*r)", variables: "Q (C), eps (F/m), r (m), E (V/m), V (V)", notes: "Zero potential reference at infinity", tags: "electrostatics gauss" },
    { id: "em-ampere", subject: "Electromagnetics & Transmission Lines", name: "Infinite Line Current Magnetic Field", expression: "H = I / (2 * pi * r) phi_hat; B = mu * H", variables: "I (A), r (m), H (A/m), B (T)", notes: "Right-hand rule around z-directed current", tags: "magnetostatics biot savart" },
    { id: "em-maxwell", subject: "Electromagnetics & Transmission Lines", name: "Maxwell's Curl Equations", expression: "curl E = -dB/dt; curl H = J + dD/dt", variables: "E (V/m), H (A/m), D (C/m^2), B (T), J (A/m^2)", notes: "Faraday's law and Ampere-Maxwell law", tags: "waves displacement current" },
    { id: "em-poynting", subject: "Electromagnetics & Transmission Lines", name: "Poynting Vector (Power Flux Density)", expression: "S = E x H; S_avg = 0.5 * Re(E_s x conj(H_s))", variables: "S (W/m^2), E (V/m), H (A/m)", notes: "Instantaneous and time-average EM power flow", tags: "wave power" },
    { id: "em-skin", subject: "Electromagnetics & Transmission Lines", name: "Skin Depth in Good Conductor", expression: "delta = 1 / sqrt(pi * f * mu * sigma)", variables: "delta (m), f (Hz), mu (H/m), sigma (S/m)", notes: "Depth where field amplitude decays to 1/e (36.8%)", tags: "conductor attenuation" },
    { id: "em-txz0", subject: "Electromagnetics & Transmission Lines", name: "Transmission Line Z0 and Propagation Constant", expression: "Z0 = sqrt((R + j*w*L)/(G + j*w*C)); gamma = sqrt((R + j*w*L)*(G + j*w*C))", variables: "R, L, G, C per unit length, w (rad/s)", notes: "Lossless case: Z0 = sqrt(L/C), beta = w*sqrt(L*C)", tags: "telegrapher characteristic impedance" },
    { id: "em-vswr", subject: "Electromagnetics & Transmission Lines", name: "Reflection Coefficient and VSWR", expression: "Gamma = (ZL - Z0) / (ZL + Z0); VSWR = (1 + |Gamma|) / (1 - |Gamma|)", variables: "ZL, Z0 (Ohm), Gamma dimensionless", notes: "Return loss RL = -20*log10(|Gamma|) dB", tags: "smith chart reflection" },
    { id: "em-zin", subject: "Electromagnetics & Transmission Lines", name: "Lossless Transmission Line Input Impedance", expression: "Zin(d) = Z0 * (ZL + j*Z0*tan(beta*d)) / (Z0 + j*ZL*tan(beta*d))", variables: "beta*d = 2*pi*(d/lambda) (rad)", notes: "Quarter-wave (d = lambda/4): Zin = Z0^2 / ZL", tags: "smith chart matching" },

    // 8. Semiconductor Physics & Digital Logic (8)
    { id: "sem-mass", subject: "Semiconductor Physics & Digital Logic", name: "Mass-Action Law (Equilibrium)", expression: "n0 * p0 = ni^2; n0 - p0 = Nd - Na", variables: "n0, p0, ni, Nd, Na (cm^-3)", notes: "Non-degenerate thermal equilibrium", tags: "carriers silicon doping" },
    { id: "sem-vbi", subject: "Semiconductor Physics & Digital Logic", name: "PN Junction Built-in Potential", expression: "Vbi = (k_B * T / q) * ln(Na * Nd / ni^2)", variables: "Vbi (V), kT/q = 25.85 mV at 300 K", notes: "Abrupt step junction barrier height", tags: "barrier voltage" },
    { id: "sem-wdep", subject: "Semiconductor Physics & Digital Logic", name: "PN Junction Depletion Width", expression: "W = sqrt((2 * eps_s / q) * (1/Na + 1/Nd) * (Vbi - Va))", variables: "W (cm), eps_s = eps_r * eps_0, Va (V)", notes: "Valid for Va < Vbi under depletion approximation", tags: "capacitance space charge" },
    { id: "sem-einstein", subject: "Semiconductor Physics & Digital Logic", name: "Einstein Diffusion-Mobility Relation", expression: "D_n / mu_n = D_p / mu_p = k_B * T / q = V_T", variables: "D (cm^2/s), mu (cm^2/(V*s)), V_T (V)", notes: "Links carrier diffusion constant to drift mobility", tags: "transport mobility" },
    { id: "sem-drift", subject: "Semiconductor Physics & Digital Logic", name: "Drift-Diffusion Electron Current Density", expression: "J_n = q * n * mu_n * E + q * D_n * (dn / dx)", variables: "J_n (A/cm^2), E (V/cm), dn/dx (cm^-4)", notes: "Hole current J_p = q*p*mu_p*E - q*D_p*(dp/dx)", tags: "current density" },
    { id: "dig-demorgan", subject: "Semiconductor Physics & Digital Logic", name: "De Morgan's Theorems", expression: "(A * B)' = A' + B'; (A + B)' = A' * B'", variables: "A, B Boolean variables", notes: "NAND/NOR duality for gate transformation", tags: "boolean logic gates" },
    { id: "dig-shannon", subject: "Semiconductor Physics & Digital Logic", name: "Shannon Boolean Expansion", expression: "f(x1, x2, ..., xn) = x1 * f(1, x2, ..., xn) + x1' * f(0, x2, ..., xn)", variables: "x1..xn Boolean variables", notes: "Foundation for 2:1 MUX synthesis and BDDs", tags: "multiplexer boolean" },
    { id: "dig-cmos", subject: "Semiconductor Physics & Digital Logic", name: "Dynamic CMOS Switching Power", expression: "P_dyn = alpha * C_L * V_DD^2 * f_clk", variables: "alpha activity factor, C_L (F), V_DD (V), f_clk (Hz)", notes: "Dominant switching power in digital VLSI", tags: "vlsi power dissipation" }
  ]);

  function searchFormulas(query = "", subject = "all") {
    const q = String(query ?? "").trim();
    if (q.length > 100) {
      throw new Error("Search query must be 100 characters or fewer.");
    }
    const subj = String(subject ?? "all").trim();
    const terms = q ? q.toLowerCase().split(/\s+/).filter(Boolean) : [];

    const items = FORMULAS.filter(item => {
      if (subj && subj.toLowerCase() !== "all" && item.subject.toLowerCase() !== subj.toLowerCase()) {
        return false;
      }
      if (!terms.length) return true;
      const haystack = (item.subject + " " + item.name + " " + item.expression + " " + item.variables + " " + item.notes + " " + item.tags).toLowerCase();
      return terms.every(t => haystack.includes(t));
    });

    const subjects = [...new Set(FORMULAS.map(f => f.subject))];
    return {
      totalCount: FORMULAS.length,
      matchCount: items.length,
      subjects,
      items
    };
  }

  window.UtilityTools = Object.freeze({
    UNIT_CATEGORIES,
    convertUnit,
    CODATA_2022_CONSTANTS,
    searchConstants,
    decodeResistor,
    encodeResistor,
    E_SERIES,
    nearestEValue,
    dividerPairs,
    FORMULAS,
    searchFormulas
  });
})();
