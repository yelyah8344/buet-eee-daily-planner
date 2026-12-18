/* Offline models for Digital Logic tools: number converter, Quine-McCluskey Boolean minimiser, and sequential simulator. */
(function () {
  "use strict";

  const MAX_TEXT_LEN = 12000;
  const MAX_WIDTH = 32;
  const MIN_WIDTH = 2;
  const MAX_MINTERM_TOKENS = 128;
  const MAX_EQ_LINES = 48;
  const MAX_SEQ_CYCLES = 64;
  const MAX_COVER_NODES = 250000;

  function intInRange(value, min, max, label) {
    const text = String(value ?? "").trim();
    if (!/^[+-]?\d+$/.test(text)) {
      throw new Error(label + " must be an integer between " + min + " and " + max + ".");
    }
    const num = Number(text);
    if (!Number.isSafeInteger(num) || num < min || num > max) {
      throw new Error(label + " must be an integer between " + min + " and " + max + ".");
    }
    return num;
  }

  function popcount(x) {
    let c = 0;
    let v = x >>> 0;
    while (v) {
      v &= v - 1;
      c++;
    }
    return c;
  }

  function popcountBig(x) {
    let c = 0n;
    let v = x;
    while (v > 0n) {
      v &= v - 1n;
      c++;
    }
    return Number(c);
  }

  // ── 1. Number System Converter ──

  function parseSignedRadix(raw, prefixRegex, digitRegex, radixPrefix, formatLabel) {
    let text = raw.trim();
    let sign = 1n;
    if (text.startsWith("-")) {
      sign = -1n;
      text = text.slice(1).trim();
    } else if (text.startsWith("+")) {
      text = text.slice(1).trim();
    }
    text = text.replace(/[\s_]+/g, "");
    if (prefixRegex) text = text.replace(prefixRegex, "");
    if (!text || !digitRegex.test(text)) {
      throw new Error("Enter a valid " + formatLabel + " integer.");
    }
    return sign * BigInt(radixPrefix + text);
  }

  function convertNumber(value, format, widthInput = 8) {
    const raw = String(value ?? "");
    if (!raw.trim()) throw new Error("Enter a number to convert.");
    if (raw.length > 128) throw new Error("Input value is too long (maximum 128 characters).");

    const fmt = String(format ?? "").trim().toLowerCase();
    const width = intInRange(widthInput, MIN_WIDTH, MAX_WIDTH, "Bit width");

    let n;
    if (fmt === "10") {
      const trimmed = raw.trim();
      if (!/^[+-]?\d+$/.test(trimmed)) {
        throw new Error("Enter a valid decimal integer (optional + or - sign, digits 0 to 9).");
      }
      n = BigInt(trimmed);
    } else if (fmt === "2") {
      n = parseSignedRadix(raw, /^0b/i, /^[01]+$/, "0b", "binary (base 2)");
    } else if (fmt === "8") {
      n = parseSignedRadix(raw, /^0o/i, /^[0-7]+$/, "0o", "octal (base 8)");
    } else if (fmt === "16") {
      n = parseSignedRadix(raw, /^0x/i, /^[0-9a-f]+$/i, "0x", "hexadecimal (base 16)");
    } else if (fmt === "twos") {
      const bits = raw.replace(/[\s_]+/g, "");
      if (!/^[01]+$/.test(bits)) {
        throw new Error("Two's complement input must contain only 0 and 1 bits.");
      }
      if (bits.length !== width) {
        throw new Error("Two's complement input must be exactly " + width + " bits (got " + bits.length + ").");
      }
      n = BigInt.asIntN(width, BigInt("0b" + bits));
    } else if (fmt === "bcd") {
      const bits = raw.replace(/[\s_]+/g, "");
      if (!/^[01]+$/.test(bits)) {
        throw new Error("8421 BCD input must contain only 0 and 1 bits.");
      }
      if (bits.length % 4 !== 0) {
        throw new Error("8421 BCD input must be a multiple of 4 bits.");
      }
      if (bits.length > 64) {
        throw new Error("8421 BCD input supports up to 16 decimal digits (64 bits).");
      }
      let digits = "";
      for (let i = 0; i < bits.length; i += 4) {
        const nibble = bits.slice(i, i + 4);
        const digit = parseInt(nibble, 2);
        if (digit > 9) {
          throw new Error("Invalid 8421 BCD nibble " + nibble + " (each 4-bit group must be 0000 to 1001).");
        }
        digits += String(digit);
      }
      n = BigInt(digits);
    } else if (fmt === "gray") {
      const bits = raw.replace(/[\s_]+/g, "");
      if (!/^[01]+$/.test(bits)) {
        throw new Error("Gray code input must contain only 0 and 1 bits.");
      }
      if (bits.length > 64) {
        throw new Error("Gray code input supports up to 64 bits.");
      }
      let bin = bits[0];
      for (let i = 1; i < bits.length; i++) {
        bin += String(Number(bin[i - 1]) ^ Number(bits[i]));
      }
      n = BigInt("0b" + bin);
    } else {
      throw new Error("Choose a supported input format (2, 8, 10, 16, twos, bcd, or gray).");
    }

    const min64 = -(1n << 63n);
    const max64 = (1n << 64n) - 1n;
    if (n < min64 || n > max64) {
      throw new Error("Value is outside the supported 64-bit integer range.");
    }

    const signStr = n < 0n ? "-" : "";
    const absN = n < 0n ? -n : n;
    const minSigned = -(1n << BigInt(width - 1));
    const maxSigned = (1n << BigInt(width - 1)) - 1n;
    const maxUnsigned = (1n << BigInt(width)) - 1n;

    const twosComplement = (n >= minSigned && n <= maxSigned)
      ? BigInt.asUintN(width, n).toString(2).padStart(width, "0")
      : null;
    const unsignedBinary = (n >= 0n && n <= maxUnsigned)
      ? n.toString(2).padStart(width, "0")
      : null;

    let bcd = null;
    let gray = null;
    if (n >= 0n) {
      bcd = n.toString(10).split("").map(d => Number(d).toString(2).padStart(4, "0")).join(" ");
      const g = n ^ (n >> 1n);
      const rawGray = g.toString(2);
      gray = n <= maxUnsigned ? rawGray.padStart(width, "0") : rawGray;
    }

    return {
      inputFormat: fmt,
      width,
      decimal: n.toString(10),
      binary: signStr + absN.toString(2),
      octal: signStr + absN.toString(8),
      hex: signStr + absN.toString(16).toUpperCase(),
      twosComplement,
      twosRange: { min: minSigned.toString(10), max: maxSigned.toString(10) },
      unsignedBinary,
      unsignedRange: { min: "0", max: maxUnsigned.toString(10) },
      bcd,
      gray
    };
  }

  // ── 2. Boolean Minimiser (Quine-McCluskey SOP/POS + K-map) ──

  function parseVariableNames(text, minCount, maxCount, label) {
    const raw = String(text ?? "").trim();
    if (!raw) throw new Error("Enter " + minCount + " to " + maxCount + " " + label + ".");
    const names = raw.split(/[\s,;]+/).filter(Boolean);
    if (names.length < minCount || names.length > maxCount) {
      throw new Error("Use " + minCount + " to " + maxCount + " " + label + ".");
    }
    const seen = new Set();
    for (const name of names) {
      if (!/^[A-Za-z][A-Za-z0-9_]{0,11}$/.test(name)) {
        throw new Error("Variable '" + name + "' must start with a letter and use letters, digits, or underscores.");
      }
      const key = name.toUpperCase();
      if (seen.has(key)) throw new Error("Duplicate variable name '" + name + "'.");
      seen.add(key);
    }
    return names;
  }

  function parseIndexList(text, maxIndex, label) {
    const raw = String(text ?? "").trim();
    if (!raw) return [];
    if (raw.length > MAX_TEXT_LEN) throw new Error(label + " input is too long.");
    const tokens = raw.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length > MAX_MINTERM_TOKENS) {
      throw new Error(label + " supports up to " + MAX_MINTERM_TOKENS + " entries.");
    }
    const set = new Set();
    for (const tok of tokens) {
      if (!/^\d+$/.test(tok)) {
        throw new Error(label + " entry '" + tok + "' must be an integer between 0 and " + maxIndex + ".");
      }
      const val = Number(tok);
      if (!Number.isSafeInteger(val) || val < 0 || val > maxIndex) {
        throw new Error(label + " entry " + tok + " must be between 0 and " + maxIndex + ".");
      }
      set.add(val);
    }
    return [...set].sort((a, b) => a - b);
  }

  function formatPattern(bits, mask, n) {
    let out = "";
    for (let pos = n - 1; pos >= 0; pos--) {
      if ((mask >> pos) & 1) out += "-";
      else out += String((bits >> pos) & 1);
    }
    return out;
  }

  function formatTerm(bits, mask, varNames, invertForPos) {
    const n = varNames.length;
    const singleChar = varNames.every(v => v.length === 1);
    const literals = [];
    for (let i = 0; i < n; i++) {
      const pos = n - 1 - i;
      if ((mask >> pos) & 1) continue;
      const bit = (bits >> pos) & 1;
      const complemented = invertForPos ? bit === 1 : bit === 0;
      literals.push(varNames[i] + (complemented ? "'" : ""));
    }
    if (!literals.length) return "1";
    if (invertForPos) return "(" + literals.join(" + ") + ")";
    return singleChar ? literals.join("") : literals.join(" * ");
  }

  function exactCover(pis, numRequired) {
    let uncovered = (1n << BigInt(numRequired)) - 1n;
    let remaining = pis.map((pi, idx) => ({
      idx,
      literals: pi.literals,
      remCov: pi.covMask
    }));
    const chosen = [];

    while (uncovered !== 0n) {
      let progress = false;

      // 1. Essential prime implicants for any active uncovered column.
      const essentialSet = new Set();
      for (let col = 0; col < numRequired; col++) {
        const bit = 1n << BigInt(col);
        if ((uncovered & bit) === 0n) continue;
        let owner = -1;
        let count = 0;
        for (let r = 0; r < remaining.length; r++) {
          if ((remaining[r].remCov & bit) !== 0n) {
            owner = r;
            count++;
            if (count > 1) break;
          }
        }
        if (count === 1) essentialSet.add(owner);
      }
      if (essentialSet.size > 0) {
        for (const r of essentialSet) {
          const item = remaining[r];
          chosen.push({ idx: item.idx, essential: true });
          uncovered &= ~item.remCov;
        }
        remaining = remaining
          .filter((_, r) => !essentialSet.has(r))
          .map(item => ({ ...item, remCov: item.remCov & uncovered }))
          .filter(item => item.remCov !== 0n);
        progress = true;
        continue;
      }

      // 2. Column dominance: if every PI covering colA also covers colB, drop colB.
      const activeCols = [];
      for (let col = 0; col < numRequired; col++) {
        const bit = 1n << BigInt(col);
        if ((uncovered & bit) === 0n) continue;
        let coverMask = 0n;
        for (let r = 0; r < remaining.length; r++) {
          if ((remaining[r].remCov & bit) !== 0n) coverMask |= 1n << BigInt(r);
        }
        activeCols.push({ col, bit, coverMask });
      }
      let droppedCols = 0n;
      for (let a = 0; a < activeCols.length; a++) {
        if ((droppedCols & activeCols[a].bit) !== 0n) continue;
        for (let b = 0; b < activeCols.length; b++) {
          if (a === b || (droppedCols & activeCols[b].bit) !== 0n) continue;
          if ((activeCols[a].coverMask & activeCols[b].coverMask) === activeCols[a].coverMask) {
            droppedCols |= activeCols[b].bit;
          }
        }
      }
      if (droppedCols !== 0n) {
        uncovered &= ~droppedCols;
        remaining = remaining
          .map(item => ({ ...item, remCov: item.remCov & uncovered }))
          .filter(item => item.remCov !== 0n);
        progress = true;
        continue;
      }

      // 3. Literal-safe row dominance: drop p1 if p2 covers a superset and has <= literals.
      const droppedRows = new Set();
      for (let i = 0; i < remaining.length; i++) {
        if (droppedRows.has(i)) continue;
        for (let j = 0; j < remaining.length; j++) {
          if (i === j || droppedRows.has(j)) continue;
          const p1 = remaining[i], p2 = remaining[j];
          if ((p1.remCov & p2.remCov) === p1.remCov && p2.literals <= p1.literals) {
            droppedRows.add(i);
            progress = true;
            break;
          }
        }
      }
      if (progress) {
        remaining = remaining.filter((_, i) => !droppedRows.has(i));
        continue;
      }
      break;
    }

    if (uncovered === 0n) return chosen;

    // 4. Exact branch-and-bound on the cyclic core.
    const coreCols = [];
    for (let col = 0; col < numRequired; col++) {
      const bit = 1n << BigInt(col);
      if ((uncovered & bit) !== 0n) coreCols.push(bit);
    }

    let bestCount = remaining.length + 1;
    let bestLits = Infinity;
    let bestPick = null;
    let nodes = 0;

    function search(remUncovered, currentPick, litSum) {
      if (++nodes > MAX_COVER_NODES) {
        throw new Error("Boolean cover search exceeded the complexity limit.");
      }
      if (remUncovered === 0n) {
        if (currentPick.length < bestCount || (currentPick.length === bestCount && litSum < bestLits)) {
          bestCount = currentPick.length;
          bestLits = litSum;
          bestPick = currentPick.slice();
        }
        return;
      }
      if (currentPick.length + 1 > bestCount) return;

      // Pick the uncovered column with the fewest covering PIs.
      let bestColBit = 0n;
      let bestCandidates = null;
      for (const colBit of coreCols) {
        if ((remUncovered & colBit) === 0n) continue;
        const cands = [];
        for (const item of remaining) {
          if ((item.remCov & colBit) !== 0n) cands.push(item);
        }
        if (!cands.length) return;
        if (!bestCandidates || cands.length < bestCandidates.length) {
          bestCandidates = cands;
          bestColBit = colBit;
          if (cands.length === 1) break;
        }
      }
      if (!bestColBit) return;

      bestCandidates.sort((a, b) => {
        const gainDiff = popcountBig(b.remCov & remUncovered) - popcountBig(a.remCov & remUncovered);
        return gainDiff !== 0 ? gainDiff : a.literals - b.literals;
      });

      for (const cand of bestCandidates) {
        const nextLits = litSum + cand.literals;
        if (currentPick.length + 1 === bestCount && nextLits >= bestLits) continue;
        currentPick.push(cand.idx);
        search(remUncovered & ~cand.remCov, currentPick, nextLits);
        currentPick.pop();
      }
    }

    search(uncovered, [], 0);
    if (!bestPick) throw new Error("Failed to find a minimal Boolean cover.");
    for (const idx of bestPick) chosen.push({ idx, essential: false });
    return chosen;
  }

  function quineMcCluskey(n, requiredIndices, dontCareIndices) {
    if (!requiredIndices.length) {
      return {
        constant: "0",
        primeImplicants: [],
        selected: []
      };
    }
    const total = 1 << n;
    if (requiredIndices.length + dontCareIndices.length === total) {
      const fullMask = total - 1;
      const pi = {
        bits: 0,
        mask: fullMask,
        literals: 0,
        pattern: "-".repeat(n),
        minterms: requiredIndices.slice(),
        covMask: (1n << BigInt(requiredIndices.length)) - 1n
      };
      return {
        constant: "1",
        primeImplicants: [pi],
        selected: [{ pi, essential: true }]
      };
    }

    const allIndices = [...new Set([...requiredIndices, ...dontCareIndices])].sort((a, b) => a - b);
    let level = allIndices.map(m => ({ bits: m, mask: 0, used: false }));
    const rawPIs = [];
    const seenPI = new Set();

    while (level.length) {
      const buckets = Array.from({ length: n + 1 }, () => []);
      for (const item of level) buckets[popcount(item.bits)].push(item);

      const nextMap = new Map();
      for (let ones = 0; ones < n; ones++) {
        const aList = buckets[ones];
        const bList = buckets[ones + 1];
        if (!aList.length || !bList.length) continue;
        for (const a of aList) {
          for (const b of bList) {
            if (a.mask !== b.mask) continue;
            const diff = a.bits ^ b.bits;
            if (diff !== 0 && (diff & (diff - 1)) === 0) {
              a.used = true;
              b.used = true;
              const newMask = a.mask | diff;
              const newBits = a.bits & ~newMask;
              const key = newBits + ":" + newMask;
              if (!nextMap.has(key)) {
                nextMap.set(key, { bits: newBits, mask: newMask, used: false });
              }
            }
          }
        }
      }

      for (const item of level) {
        if (!item.used) {
          const key = item.bits + ":" + item.mask;
          if (!seenPI.has(key)) {
            seenPI.add(key);
            rawPIs.push({ bits: item.bits, mask: item.mask });
          }
        }
      }
      level = [...nextMap.values()];
    }

    const pis = [];
    for (const pi of rawPIs) {
      let covMask = 0n;
      const covered = [];
      for (let i = 0; i < requiredIndices.length; i++) {
        const m = requiredIndices[i];
        if ((m & ~pi.mask) === pi.bits) {
          covMask |= 1n << BigInt(i);
          covered.push(m);
        }
      }
      if (covMask !== 0n) {
        pis.push({
          bits: pi.bits,
          mask: pi.mask,
          literals: n - popcount(pi.mask),
          pattern: formatPattern(pi.bits, pi.mask, n),
          minterms: covered,
          covMask
        });
      }
    }

    pis.sort((a, b) => a.literals - b.literals || a.bits - b.bits || a.mask - b.mask);
    const trueEssentialSet = new Set();
    for (let col = 0; col < requiredIndices.length; col++) {
      const bit = 1n << BigInt(col);
      let owner = -1;
      let count = 0;
      for (let i = 0; i < pis.length; i++) {
        if ((pis[i].covMask & bit) !== 0n) {
          owner = i;
          count++;
          if (count > 1) break;
        }
      }
      if (count === 1) trueEssentialSet.add(owner);
    }

    const chosen = exactCover(pis, requiredIndices.length);
    const chosenSet = new Set(chosen.map(c => c.idx));
    const selected = chosen
      .map(c => ({ pi: pis[c.idx], essential: trueEssentialSet.has(c.idx) }))
      .sort((a, b) => a.pi.literals - b.pi.literals || a.pi.bits - b.pi.bits || a.pi.mask - b.pi.mask);

    return {
      constant: null,
      primeImplicants: pis.map((pi, idx) => ({ ...pi, essential: trueEssentialSet.has(idx), selected: chosenSet.has(idx) })),
      selected
    };
  }

  function buildKmap(varNames, mintermSet, dontCareSet) {
    const n = varNames.length;
    if (n < 2 || n > 4) return null;
    const gray2 = [0, 1, 3, 2];
    const rowGray = n === 4 ? gray2 : [0, 1];
    const colGray = n === 2 ? [0, 1] : gray2;
    const colBits = n === 2 ? 1 : 2;
    const rowLabel = n === 4 ? varNames[0] + varNames[1] : varNames[0];
    const colLabel = n === 2 ? varNames[1] : n === 3 ? varNames[1] + varNames[2] : varNames[2] + varNames[3];
    const rowHeaders = rowGray.map(v => v.toString(2).padStart(n === 4 ? 2 : 1, "0"));
    const colHeaders = colGray.map(v => v.toString(2).padStart(colBits, "0"));
    const cells = rowGray.map(r =>
      colGray.map(c => {
        const index = (r << colBits) | c;
        const value = mintermSet.has(index) ? "1" : dontCareSet.has(index) ? "X" : "0";
        return { index, value };
      })
    );
    return { rowLabel, colLabel, rowHeaders, colHeaders, cells };
  }

  function minimiseBoolean(variablesInput, mintermsInput, dontCaresInput = "") {
    const variables = parseVariableNames(variablesInput, 2, 6, "Boolean variables");
    const n = variables.length;
    const maxIndex = (1 << n) - 1;
    const minterms = parseIndexList(mintermsInput, maxIndex, "Minterms");
    const dontCares = parseIndexList(dontCaresInput, maxIndex, "Don't cares");

    const mintermSet = new Set(minterms);
    const dontCareSet = new Set(dontCares);
    for (const m of minterms) {
      if (dontCareSet.has(m)) {
        throw new Error("Index " + m + " cannot appear in both minterms and don't cares.");
      }
    }

    const maxterms = [];
    for (let i = 0; i <= maxIndex; i++) {
      if (!mintermSet.has(i) && !dontCareSet.has(i)) maxterms.push(i);
    }

    const sopRes = quineMcCluskey(n, minterms, dontCares);
    const sopTerms = sopRes.constant
      ? [sopRes.constant]
      : sopRes.selected.map(s => formatTerm(s.pi.bits, s.pi.mask, variables, false));
    const sop = sopRes.constant || sopTerms.join(" + ");

    let posRes;
    let posTerms;
    let pos;
    if (!minterms.length) {
      posRes = { constant: "0", primeImplicants: [], selected: [] };
      posTerms = ["0"];
      pos = "0";
    } else if (!maxterms.length) {
      posRes = { constant: "1", primeImplicants: [], selected: [] };
      posTerms = ["1"];
      pos = "1";
    } else {
      posRes = quineMcCluskey(n, maxterms, dontCares);
      posTerms = posRes.constant
        ? [posRes.constant]
        : posRes.selected.map(s => formatTerm(s.pi.bits, s.pi.mask, variables, true));
      pos = posRes.constant || posTerms.join("");
    }

    const primeImplicants = sopRes.primeImplicants.map(pi => ({
      pattern: pi.pattern,
      term: formatTerm(pi.bits, pi.mask, variables, false),
      minterms: pi.minterms,
      essential: pi.essential,
      selected: sopRes.selected.some(s => s.pi.bits === pi.bits && s.pi.mask === pi.mask)
    }));

    return {
      variables,
      minterms,
      dontCares,
      maxterms,
      sop,
      pos,
      sopTerms,
      posTerms,
      primeImplicants,
      kmap: buildKmap(variables, mintermSet, dontCareSet)
    };
  }

  // ── 3. Sequential Logic Simulator ──

  const GATE_OPS = {
    NOT: { min: 1, max: 1, fn: ([a]) => 1 - a },
    BUF: { min: 1, max: 1, fn: ([a]) => a },
    AND: { min: 2, max: 8, fn: args => args.every(Boolean) ? 1 : 0 },
    OR: { min: 2, max: 8, fn: args => args.some(Boolean) ? 1 : 0 },
    NAND: { min: 2, max: 8, fn: args => args.every(Boolean) ? 0 : 1 },
    NOR: { min: 2, max: 8, fn: args => args.some(Boolean) ? 0 : 1 },
    XOR: { min: 2, max: 8, fn: args => args.reduce((acc, v) => acc ^ v, 0) },
    XNOR: { min: 2, max: 8, fn: args => 1 - args.reduce((acc, v) => acc ^ v, 0) }
  };

  function tokenizeBoolean(expr, lineNum) {
    const tokens = [];
    let i = 0;
    while (i < expr.length) {
      const ch = expr[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if ("'~!&*^+|(),".includes(ch)) {
        tokens.push({ type: ch, value: ch });
        i++;
        continue;
      }
      if (ch === "0" || ch === "1") {
        if (i + 1 < expr.length && /[A-Za-z0-9_]/.test(expr[i + 1])) {
          throw new Error("Line " + lineNum + " has an invalid number or identifier starting with '" + ch + "'.");
        }
        tokens.push({ type: "CONST", value: Number(ch) });
        i++;
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let j = i + 1;
        while (j < expr.length && /[A-Za-z0-9_]/.test(expr[j])) j++;
        const word = expr.slice(i, j).toUpperCase();
        tokens.push({ type: "IDENT", value: word });
        i = j;
        continue;
      }
      throw new Error("Line " + lineNum + " contains unsupported character '" + ch + "'.");
    }
    return tokens;
  }

  function compileBooleanExpr(expr, lineNum) {
    const tokens = tokenizeBoolean(expr, lineNum);
    if (!tokens.length) throw new Error("Line " + lineNum + " is missing a right-hand expression.");
    let pos = 0;
    const deps = new Set();
    const peek = () => tokens[pos] || null;
    const consume = () => tokens[pos++];

    function startsUnary(tok) {
      return tok && (tok.type === "CONST" || tok.type === "IDENT" || tok.type === "(" || tok.type === "~" || tok.type === "!");
    }

    function parseOr() {
      let fn = parseXor();
      while (peek() && (peek().type === "+" || peek().type === "|")) {
        consume();
        const right = parseXor();
        const left = fn;
        fn = env => left(env) | right(env);
      }
      return fn;
    }

    function parseXor() {
      let fn = parseAnd();
      while (peek() && peek().type === "^") {
        consume();
        const right = parseAnd();
        const left = fn;
        fn = env => left(env) ^ right(env);
      }
      return fn;
    }

    function parseAnd() {
      let fn = parseUnary();
      while (peek()) {
        const tok = peek();
        if (tok.type === "&" || tok.type === "*") {
          consume();
          const right = parseUnary();
          const left = fn;
          fn = env => left(env) & right(env);
        } else if (startsUnary(tok)) {
          const right = parseUnary();
          const left = fn;
          fn = env => left(env) & right(env);
        } else {
          break;
        }
      }
      return fn;
    }

    function parseUnary() {
      if (peek() && (peek().type === "~" || peek().type === "!")) {
        consume();
        const inner = parseUnary();
        return env => 1 - inner(env);
      }
      return parsePostfix();
    }

    function parsePostfix() {
      let fn = parsePrimary();
      while (peek() && peek().type === "'") {
        consume();
        const inner = fn;
        fn = env => 1 - inner(env);
      }
      return fn;
    }

    function parsePrimary() {
      const tok = consume();
      if (!tok) throw new Error("Line " + lineNum + " has an incomplete Boolean expression.");
      if (tok.type === "CONST") {
        const val = tok.value;
        return () => val;
      }
      if (tok.type === "(") {
        const inner = parseOr();
        const close = consume();
        if (!close || close.type !== ")") throw new Error("Line " + lineNum + " has an unclosed parenthesis.");
        return inner;
      }
      if (tok.type === "IDENT") {
        const gate = GATE_OPS[tok.value];
        if (gate && peek() && peek().type === "(") {
          consume();
          const args = [];
          if (!peek() || peek().type === ")") {
            throw new Error("Line " + lineNum + ": gate " + tok.value + " needs inputs.");
          }
          args.push(parseOr());
          while (peek() && peek().type === ",") {
            consume();
            args.push(parseOr());
          }
          const close = consume();
          if (!close || close.type !== ")") {
            throw new Error("Line " + lineNum + ": expected ')' after " + tok.value + " arguments.");
          }
          if (args.length < gate.min || args.length > gate.max) {
            throw new Error("Line " + lineNum + ": gate " + tok.value + " received the wrong number of inputs.");
          }
          const op = gate.fn;
          return env => op(args.map(a => a(env)));
        }
        if (gate) {
          throw new Error("Line " + lineNum + ": '" + tok.value + "' is a reserved gate name.");
        }
        const name = tok.value;
        deps.add(name);
        return env => env.get(name);
      }
      throw new Error("Line " + lineNum + " has unexpected token '" + tok.value + "'.");
    }

    const evaluate = parseOr();
    if (pos < tokens.length) {
      throw new Error("Line " + lineNum + " has unexpected trailing token '" + tokens[pos].value + "'.");
    }
    return { evaluate, deps: [...deps] };
  }

  function parseSignalList(text, minCount, maxCount, label) {
    const raw = String(text ?? "").trim();
    if (!raw) {
      if (minCount === 0) return [];
      throw new Error("Enter " + minCount + " to " + maxCount + " " + label + ".");
    }
    const items = raw.toUpperCase().split(/[\s,;]+/).filter(Boolean);
    if (items.length < minCount || items.length > maxCount) {
      throw new Error("Use " + minCount + " to " + maxCount + " " + label + ".");
    }
    const seen = new Set();
    for (const name of items) {
      if (!/^[A-Z][A-Z0-9_]{0,11}$/.test(name)) {
        throw new Error("Signal '" + name + "' must start with a letter and use letters, digits, or underscores.");
      }
      if (GATE_OPS[name]) {
        throw new Error("Signal name '" + name + "' is a reserved gate keyword.");
      }
      if (seen.has(name)) throw new Error("Duplicate signal name '" + name + "'.");
      seen.add(name);
    }
    return items;
  }

  function parseBitVector(text, expectedLen, label) {
    const raw = String(text ?? "").trim();
    if (!raw) throw new Error("Enter " + label + " (" + expectedLen + " bits).");
    const tokens = raw.split(/[\s,;]+/).filter(Boolean);
    let bits;
    if (tokens.length === 1 && tokens[0].length === expectedLen && /^[01]+$/.test(tokens[0])) {
      bits = tokens[0].split("").map(Number);
    } else {
      if (tokens.length !== expectedLen) {
        throw new Error(label + " must specify " + expectedLen + " bit(s) (got " + tokens.length + ").");
      }
      bits = tokens.map(tok => {
        if (tok !== "0" && tok !== "1") {
          throw new Error(label + " values must be 0 or 1 (got '" + tok + "').");
        }
        return Number(tok);
      });
    }
    return bits;
  }

  function parseInputSequence(sequenceText, numInputs) {
    const raw = String(sequenceText ?? "").trim();
    if (numInputs === 0) {
      const cycles = intInRange(raw || "8", 1, MAX_SEQ_CYCLES, "Clock cycles");
      return Array.from({ length: cycles }, () => []);
    }
    if (!raw) throw new Error("Enter a clocked input sequence.");
    if (raw.length > MAX_TEXT_LEN) throw new Error("Input sequence is too long.");

    let cycles;
    if (numInputs === 1) {
      const tokens = raw.split(/[\s,;]+/).filter(Boolean);
      const flat = [];
      for (const tok of tokens) {
        if (!/^[01]+$/.test(tok)) {
          throw new Error("Input sequence entry '" + tok + "' must contain only 0 and 1.");
        }
        for (const ch of tok) flat.push([Number(ch)]);
      }
      cycles = flat;
    } else {
      const hasMajorSep = /[,;\n]/.test(raw);
      const chunks = (hasMajorSep ? raw.split(/[,\n;]+/) : raw.split(/\s+/))
        .map(s => s.trim())
        .filter(Boolean);
      cycles = chunks.map((chunk, idx) => {
        const compact = chunk.replace(/\s+/g, "");
        if (!/^[01]+$/.test(compact) || compact.length !== numInputs) {
          throw new Error("Clock cycle " + (idx + 1) + " ('" + chunk + "') must provide " + numInputs + " bits (0 or 1).");
        }
        return compact.split("").map(Number);
      });
    }

    if (!cycles.length || cycles.length > MAX_SEQ_CYCLES) {
      throw new Error("Clocked input sequence must have between 1 and " + MAX_SEQ_CYCLES + " clock cycles.");
    }
    return cycles;
  }

  function simulateSequential({ flipFlops: ffText, inputs: inText = "", outputs: outText = "", initial, equations, sequence }) {
    const flipFlops = parseSignalList(ffText, 1, 4, "flip-flop state variables");
    const inputs = parseSignalList(inText, 0, 4, "external inputs");
    const outputs = parseSignalList(outText, 0, 4, "combinational outputs");

    if (flipFlops.length + inputs.length > 6) {
      throw new Error("Total flip-flops plus external inputs can be at most 6 (so the state table stays within 64 rows).");
    }

    const declaredNames = new Set(flipFlops);
    for (const name of inputs) {
      if (declaredNames.has(name)) throw new Error("Signal '" + name + "' cannot be both a flip-flop and an input.");
      declaredNames.add(name);
    }
    for (const name of outputs) {
      if (declaredNames.has(name)) throw new Error("Output '" + name + "' cannot reuse a flip-flop or input name.");
      declaredNames.add(name);
    }

    const initialState = parseBitVector(initial, flipFlops.length, "Initial state");
    const inputSequence = parseInputSequence(sequence, inputs.length);

    const ffTargetMap = new Map();
    for (const ff of flipFlops) {
      for (const pin of ["D", "J", "K", "T"]) {
        ffTargetMap.set(pin + "_" + ff, { ff, pin });
        const shortName = pin + ff;
        if (!declaredNames.has(shortName)) {
          ffTargetMap.set(shortName, { ff, pin });
        }
      }
    }

    const eqSource = String(equations ?? "");
    if (eqSource.length > MAX_TEXT_LEN) throw new Error("Equations text is too long.");
    const eqRows = eqSource.split(/\r?\n/)
      .map((raw, idx) => ({ text: raw.replace(/#.*/, "").trim(), line: idx + 1 }))
      .filter(row => row.text);
    if (!eqRows.length) throw new Error("Enter flip-flop next-input Boolean equations.");
    if (eqRows.length > MAX_EQ_LINES) throw new Error("Use up to " + MAX_EQ_LINES + " equation lines.");

    const ffPins = new Map(flipFlops.map(ff => [ff, new Map()]));
    const combDefs = new Map();

    for (const { text, line } of eqRows) {
      const m = text.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
      if (!m) throw new Error("Line " + line + " must look like D_A = A ^ X.");
      const lhs = m[1].toUpperCase();
      const rhs = m[2].trim();
      const compiled = compileBooleanExpr(rhs, line);

      const ffTarget = ffTargetMap.get(lhs);
      if (ffTarget) {
        const pins = ffPins.get(ffTarget.ff);
        if (pins.has(ffTarget.pin)) {
          throw new Error("Flip-flop input " + ffTarget.pin + "_" + ffTarget.ff + " has multiple definitions.");
        }
        pins.set(ffTarget.pin, { label: ffTarget.pin + "_" + ffTarget.ff, ...compiled });
      } else {
        if (flipFlops.includes(lhs) || inputs.includes(lhs)) {
          throw new Error("Line " + line + " cannot redefine flip-flop or input '" + lhs + "'.");
        }
        if (GATE_OPS[lhs]) {
          throw new Error("Line " + line + " cannot use reserved gate name '" + lhs + "'.");
        }
        if (combDefs.has(lhs)) {
          throw new Error("Signal '" + lhs + "' has multiple definitions.");
        }
        combDefs.set(lhs, compiled);
      }
    }

    const ffSpecs = flipFlops.map(ff => {
      const pins = ffPins.get(ff);
      const hasD = pins.has("D");
      const hasT = pins.has("T");
      const hasJ = pins.has("J");
      const hasK = pins.has("K");
      const typeCount = (hasD ? 1 : 0) + (hasT ? 1 : 0) + ((hasJ || hasK) ? 1 : 0);
      if (typeCount === 0) {
        throw new Error("Flip-flop " + ff + " needs a D_" + ff + ", T_" + ff + ", or J_" + ff + "/K_" + ff + " equation.");
      }
      if (typeCount > 1) {
        throw new Error("Flip-flop " + ff + " cannot mix D, T, and JK equations.");
      }
      if (hasJ !== hasK) {
        throw new Error("JK flip-flop " + ff + " needs both J_" + ff + " and K_" + ff + " equations.");
      }
      const type = hasD ? "D" : hasT ? "T" : "JK";
      const orderedPins = type === "JK" ? [pins.get("J"), pins.get("K")] : [pins.get(type)];
      return { name: ff, type, pins: orderedPins };
    });

    for (const outName of outputs) {
      if (!combDefs.has(outName)) {
        throw new Error("Declared output '" + outName + "' has no equation.");
      }
    }

    // Topological sort for combinational signals, checking undefined refs and feedback loops.
    const baseReady = new Set([...flipFlops, ...inputs]);
    const visited = new Set();
    const visiting = new Set();
    const combOrder = [];

    function visitComb(name) {
      if (baseReady.has(name) || visited.has(name)) return;
      if (visiting.has(name)) {
        throw new Error("Feedback loop at '" + name + "' in combinational equations.");
      }
      const def = combDefs.get(name);
      if (!def) {
        throw new Error("Signal '" + name + "' is undefined.");
      }
      visiting.add(name);
      for (const dep of def.deps) visitComb(dep);
      visiting.delete(name);
      visited.add(name);
      combOrder.push([name, def.evaluate]);
    }

    for (const spec of ffSpecs) {
      for (const pin of spec.pins) {
        for (const dep of pin.deps) visitComb(dep);
      }
    }
    for (const outName of outputs) visitComb(outName);
    for (const name of combDefs.keys()) visitComb(name);

    function stepCircuit(stateBits, inputBits) {
      const env = new Map();
      flipFlops.forEach((name, i) => env.set(name, stateBits[i]));
      inputs.forEach((name, i) => env.set(name, inputBits[i]));
      for (const [name, fn] of combOrder) {
        env.set(name, fn(env) ? 1 : 0);
      }

      const ffInputValues = [];
      const nextState = flipFlops.map((_, idx) => {
        const spec = ffSpecs[idx];
        const q = stateBits[idx];
        if (spec.type === "D") {
          const d = spec.pins[0].evaluate(env) ? 1 : 0;
          ffInputValues.push(d);
          return d;
        }
        if (spec.type === "T") {
          const t = spec.pins[0].evaluate(env) ? 1 : 0;
          ffInputValues.push(t);
          return t ^ q;
        }
        const j = spec.pins[0].evaluate(env) ? 1 : 0;
        const k = spec.pins[1].evaluate(env) ? 1 : 0;
        ffInputValues.push(j, k);
        return (j && !q) || (!k && q) ? 1 : 0;
      });

      const outValues = outputs.map(name => env.get(name));
      return { ffInputValues, nextState, outValues };
    }

    // Build full state transition table.
    const ffPinHeaders = ffSpecs.flatMap(spec => spec.pins.map(p => p.label));
    const stateHeaders = [
      ...flipFlops.map(name => name + "(t)"),
      ...inputs,
      ...ffPinHeaders,
      ...flipFlops.map(name => name + "(t+1)"),
      ...outputs
    ];
    const totalVars = flipFlops.length + inputs.length;
    const stateRows = [];
    for (let idx = 0; idx < (1 << totalVars); idx++) {
      const st = flipFlops.map((_, i) => (idx >> (totalVars - 1 - i)) & 1);
      const inp = inputs.map((_, i) => (idx >> (inputs.length - 1 - i)) & 1);
      const { ffInputValues, nextState, outValues } = stepCircuit(st, inp);
      stateRows.push([...st, ...inp, ...ffInputValues, ...nextState, ...outValues]);
    }

    // Run clocked input sequence.
    let current = initialState.slice();
    const stateSeries = [current.slice()];
    const outputSeries = [];
    const trace = [];

    for (let cycle = 0; cycle < inputSequence.length; cycle++) {
      const inp = inputSequence[cycle];
      const { ffInputValues, nextState, outValues } = stepCircuit(current, inp);
      trace.push({
        cycle,
        presentState: current.slice(),
        inputs: inp.slice(),
        ffInputs: ffInputValues.slice(),
        nextState: nextState.slice(),
        outputs: outValues.slice()
      });
      outputSeries.push(outValues);
      current = nextState;
      stateSeries.push(current.slice());
    }

    const traceHeaders = [
      "Cycle",
      ...flipFlops.map(name => name + "(t)"),
      ...inputs,
      ...ffPinHeaders,
      ...flipFlops.map(name => name + "(t+1)"),
      ...outputs
    ];
    const traceRows = trace.map(row => [
      row.cycle,
      ...row.presentState,
      ...row.inputs,
      ...row.ffInputs,
      ...row.nextState,
      ...row.outputs
    ]);

    return {
      flipFlops: ffSpecs.map(s => ({ name: s.name, type: s.type })),
      inputs,
      outputs,
      initialState,
      finalState: current,
      stateTable: { headers: stateHeaders, rows: stateRows },
      traceTable: { headers: traceHeaders, rows: traceRows },
      trace,
      waveform: {
        cycles: inputSequence.length,
        signals: [
          ...inputs.map((name, i) => ({
            name,
            kind: "input",
            values: inputSequence.map(vec => vec[i])
          })),
          ...flipFlops.map((name, i) => ({
            name,
            kind: "state",
            values: stateSeries.map(st => st[i])
          })),
          ...outputs.map((name, i) => ({
            name,
            kind: "output",
            values: outputSeries.map(out => out[i])
          }))
        ]
      }
    };
  }

  window.DigitalTools = Object.freeze({
    convertNumber,
    minimiseBoolean,
    simulateSequential
  });
})();
