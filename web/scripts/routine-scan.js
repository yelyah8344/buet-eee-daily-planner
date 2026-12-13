(function () {
  "use strict";

  var DAY_SHORT_MAP = {
    su: 0, sun: 0, sunday: 0,
    mo: 1, mon: 1, monday: 1,
    tu: 2, tue: 2, tues: 2, tuesday: 2,
    we: 3, wed: 3, wednesday: 3,
    th: 4, thu: 4, thur: 4, thurs: 4, thursday: 4,
    fr: 5, fri: 5, friday: 5,
    sa: 6, sat: 6, saturday: 6
  };

  // Standard BUET academic week progression (Saturday -> Friday)
  var BUET_DAY_ORDER = [6, 0, 1, 2, 3, 4, 5];

  var DEPT_CODES = ["EEE", "CSE", "ME", "CE", "MATH", "PHY", "CHEM", "HUM", "IPE"];

  function lumAt(data, width, x, y) {
    var i = (y * width + x) * 4;
    return (data[i] + data[i + 1] + data[i + 2]) / 3;
  }

  function clusterInts(nums, maxGap) {
    var gap = maxGap || 3;
    var groups = [];
    for (var i = 0; i < nums.length; i++) {
      var n = nums[i];
      if (!groups.length || n - groups[groups.length - 1][groups[groups.length - 1].length - 1] > gap) {
        groups.push([n]);
      } else {
        groups[groups.length - 1].push(n);
      }
    }
    return groups.map(function (g) {
      var sum = 0;
      for (var j = 0; j < g.length; j++) sum += g[j];
      return Math.round(sum / g.length);
    });
  }

  function median(arr) {
    if (!arr.length) return 0;
    var s = arr.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function trimTinyMarginClusters(bounds, totalSpan, minFraction) {
    if (bounds.length < 3) return bounds;
    var gaps = [];
    for (var i = 0; i < bounds.length - 1; i++) {
      gaps.push(bounds[i + 1] - bounds[i]);
    }
    var med = median(gaps);
    var res = bounds.slice();
    while (res.length >= 3 && (res[1] - res[0]) < Math.max(14, med * minFraction)) {
      res.shift();
    }
    while (res.length >= 3 && (res[res.length - 1] - res[res.length - 2]) < Math.max(14, med * minFraction)) {
      res.pop();
    }
    return res;
  }

  function detectGridGeometry(canvas) {
    var ctx = canvas.getContext("2d", { willReadFrequently: true });
    var w = canvas.width;
    var h = canvas.height;
    var img = ctx.getImageData(0, 0, w, h);
    var d = img.data;

    // 1. Find major horizontal grid borders (avoid outer 4px image frame)
    var outerH = [];
    for (var y = 6; y < h - 6; y++) {
      var dark = 0;
      for (var x = 6; x < w - 6; x++) {
        if (lumAt(d, w, x, y) < 185) dark++;
      }
      if (dark > (w - 12) * 0.58) outerH.push(y);
    }
    var hClusters = clusterInts(outerH, 3);
    if (hClusters.length < 2) return null;
    var tTop = hClusters[0];
    var tBot = hClusters[hClusters.length - 1];
    if (tBot - tTop < h * 0.35) return null;

    // 2. Find approximate table left/right borders across [tTop..tBot]
    var outerV = [];
    for (var x = 6; x < w - 6; x++) {
      var vDark = 0;
      for (var y = tTop; y <= tBot; y++) {
        if (lumAt(d, w, x, y) < 205) vDark++;
      }
      if (vDark > (tBot - tTop) * 0.55) outerV.push(x);
    }
    var vOuterClusters = clusterInts(outerV, 3);
    if (vOuterClusters.length < 2) return null;
    var tLeft = vOuterClusters[0];
    var tRight = vOuterClusters[vOuterClusters.length - 1];
    if (tRight - tLeft < w * 0.5) return null;

    // 3. Find header bottom line (first strong horizontal line below tTop)
    var hdrSearchEnd = Math.min(tBot - 40, tTop + Math.round((tBot - tTop) * 0.28));
    var hdrBotCandidates = [];
    for (var y = tTop + 20; y <= hdrSearchEnd; y++) {
      var hDark = 0;
      for (var x = tLeft + 8; x <= tRight - 8; x++) {
        if (lumAt(d, w, x, y) < 220) hDark++;
      }
      if (hDark > (tRight - tLeft - 16) * 0.65) hdrBotCandidates.push(y);
    }
    var hdrClusters = clusterInts(hdrBotCandidates, 3);
    if (!hdrClusters.length) return null;
    var hdrBot = hdrClusters[0];

    // 4. Detect all period column borders inside the header band [tTop+4 .. hdrBot-4]
    var hdrBandH = hdrBot - tTop - 8;
    if (hdrBandH < 12) return null;
    var colRaw = [];
    for (var x = tLeft; x <= tRight; x++) {
      var cDark = 0;
      for (var y = tTop + 4; y <= hdrBot - 4; y++) {
        if (lumAt(d, w, x, y) < 238) cDark++;
      }
      if (cDark > hdrBandH * 0.68) colRaw.push(x);
    }
    var colBounds = trimTinyMarginClusters(clusterInts(colRaw, 3), tRight - tLeft, 0.35);
    if (colBounds.length < 4) return null;

    // Subdivide any wide period column gap where a faint border was missed
    if (colBounds.length >= 4) {
      var periodGaps = [];
      for (var c = 1; c < colBounds.length - 1; c++) {
        periodGaps.push(colBounds[c + 1] - colBounds[c]);
      }
      var medPeriodW = median(periodGaps);
      if (medPeriodW > 30) {
        var fixedCols = [colBounds[0], colBounds[1]];
        for (var c = 1; c < colBounds.length - 1; c++) {
          var gap = colBounds[c + 1] - colBounds[c];
          if (gap > medPeriodW * 1.75 && gap < medPeriodW * 3.4) {
            var pieces = Math.round(gap / medPeriodW);
            for (var p = 1; p < pieces; p++) {
              fixedCols.push(Math.round(colBounds[c] + (gap * p) / pieces));
            }
          }
          fixedCols.push(colBounds[c + 1]);
        }
        colBounds = fixedCols;
      }
    }

    // 5. Detect day row boundaries inside Day column [colBounds[0]+5 .. colBounds[1]-5]
    var dx1 = colBounds[0] + 5;
    var dx2 = colBounds[1] - 5;
    var dayW = dx2 - dx1;
    if (dayW < 15) return null;
    var dayHRaw = [];
    for (var y = tTop; y <= tBot; y++) {
      var dDark = 0;
      for (var x = dx1; x <= dx2; x++) {
        if (lumAt(d, w, x, y) < 238) dDark++;
      }
      if (dDark > dayW * 0.7) dayHRaw.push(y);
    }
    var rowBounds = clusterInts(dayHRaw, 3);
    // Snap/dedup near hdrBot so rowBounds starts cleanly with [tTop, hdrBot, ...]
    rowBounds = rowBounds.filter(function (ry) {
      return Math.abs(ry - hdrBot) > 8 && ry > tTop + 8 && ry < tBot - 8;
    });
    rowBounds.unshift(hdrBot);
    rowBounds.unshift(tTop);
    rowBounds.push(tBot);
    rowBounds = clusterInts(rowBounds, 4);
    if (rowBounds.length < 3) return null;

    var numPeriods = colBounds.length - 2;
    var numDayRows = rowBounds.length - 2;

    // Helper: check if internal continuous vertical border line exists between col c and c+1 within [yA..yB]
    function hasVerticalDivider(colBorderX, yA, yB) {
      var spanY = Math.max(1, yB - yA - 10);
      var dark = 0;
      var curRun = 0;
      var maxRun = 0;
      for (var y = yA + 5; y <= yB - 5; y++) {
        var minLum = Math.min(
          lumAt(d, w, Math.max(0, colBorderX - 1), y),
          lumAt(d, w, colBorderX, y),
          lumAt(d, w, Math.min(w - 1, colBorderX + 1), y)
        );
        if (minLum < 235) {
          dark++;
          curRun++;
          if (curRun > maxRun) maxRun = curRun;
        } else {
          curRun = 0;
        }
      }
      return (dark / spanY > 0.65) && (maxRun >= spanY * 0.45);
    }

    // Helper: check if sub-box has ink pixels
    function boxHasInk(xA, yA, xB, yB) {
      var ink = 0;
      var padX = Math.min(6, Math.floor((xB - xA) * 0.1));
      var padY = Math.min(4, Math.floor((yB - yA) * 0.1));
      for (var y = yA + padY; y <= yB - padY; y += 2) {
        for (var x = xA + padX; x <= xB - padX; x += 2) {
          if (lumAt(d, w, x, y) < 185) {
            ink++;
            if (ink >= 6) return true;
          }
        }
      }
      return false;
    }

    // 6. Build occupied sub-cell regions (respecting horizontal col-spans and vertical sub-splits)
    var cells = [];
    for (var r = 0; r < numDayRows; r++) {
      var rTop = rowBounds[r + 1];
      var rBot = rowBounds[r + 2];
      var c = 0;
      while (c < numPeriods) {
        var cEnd = c;
        while (cEnd + 1 < numPeriods && !hasVerticalDivider(colBounds[cEnd + 2], rTop, rBot)) {
          cEnd++;
        }
        var xA = colBounds[c + 1];
        var xB = colBounds[cEnd + 2];

        // Find internal horizontal sub-row splits across [xA+5 .. xB-5]
        var splitCandidates = [];
        var spanX = Math.max(1, xB - xA - 10);
        for (var y = rTop + 10; y <= rBot - 10; y++) {
          var rowDark = 0;
          for (var x = xA + 5; x <= xB - 5; x++) {
            var minL = Math.min(
              lumAt(d, w, x, y),
              lumAt(d, w, x, Math.min(h - 1, y + 1))
            );
            if (minL < 235) rowDark++;
          }
          if (rowDark / spanX > 0.74) splitCandidates.push(y);
        }
        var subYs = [rTop].concat(clusterInts(splitCandidates, 3)).concat([rBot]);
        subYs = clusterInts(subYs, 4);

        for (var s = 0; s < subYs.length - 1; s++) {
          var yA = subYs[s];
          var yB = subYs[s + 1];
          if (yB - yA < 14) continue;
          if (boxHasInk(xA, yA, xB, yB)) {
            cells.push({
              id: "cell_" + r + "_" + c + "_" + s,
              dayRow: r,
              colStart: c,
              colEnd: cEnd,
              subIdx: s,
              subTotal: subYs.length - 1,
              x: xA,
              y: yA,
              w: xB - xA,
              h: yB - yA
            });
          }
        }
        c = cEnd + 1;
      }
    }

    return {
      width: w,
      height: h,
      tableRect: { x: tLeft, y: tTop, w: tRight - tLeft, h: tBot - tTop },
      hdrTop: tTop,
      hdrBot: hdrBot,
      colBounds: colBounds,
      rowBounds: rowBounds,
      numPeriods: numPeriods,
      numDayRows: numDayRows,
      cells: cells
    };
  }

  function renderUpscaledFullPng(imgEl, scale) {
    var c = document.createElement("canvas");
    c.width = Math.round(imgEl.naturalWidth * scale);
    c.height = Math.round(imgEl.naturalHeight * scale);
    var ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(imgEl, 0, 0, c.width, c.height);
    return c.toDataURL("image/png").split(",")[1];
  }

  function renderCellCropPng(srcCanvas, rect, scale, pad) {
    var insetX = Math.min(1, Math.floor(rect.w * 0.02));
    var insetY = Math.min(1, Math.floor(rect.h * 0.02));
    var sx = Math.max(0, rect.x + insetX);
    var sy = Math.max(0, rect.y + insetY);
    var sw = Math.max(1, rect.w - insetX * 2);
    var sh = Math.max(1, rect.h - insetY * 2);
    var c = document.createElement("canvas");
    c.width = Math.round(sw * scale + pad * 2);
    c.height = Math.round(sh * scale + pad * 2);
    var ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(srcCanvas, sx, sy, sw, sh, pad, pad, Math.round(sw * scale), Math.round(sh * scale));
    return c.toDataURL("image/png").split(",")[1];
  }

  function parsePeriodTimes(words, colBounds, hdrTop, hdrBot, numPeriods, scaleFull) {
    var hdrWords = words.filter(function (wd) {
      var cy = (wd.y + wd.h / 2) / scaleFull;
      return cy >= hdrTop && cy <= hdrBot;
    });

    var cols = [];
    for (var c = 0; c < numPeriods; c++) {
      var xL = colBounds[c + 1];
      var xR = colBounds[c + 2];
      var inCol = hdrWords.filter(function (wd) {
        var cx = (wd.x + wd.w / 2) / scaleFull;
        return cx >= xL - 2 && cx <= xR + 2;
      }).sort(function (a, b) { return a.x - b.x; });

      var text = inCol.map(function (w) { return w.text; }).join(" ");
      var times = [];
      // Normalize OCR glitches in header time tokens like "1000", "350", "9.00", "1260", "980"
      var tokens = text.replace(/[^\d:.]/g, " ").split(/\s+/);
      for (var t = 0; t < tokens.length; t++) {
        var tok = tokens[t];
        var m = /^(\d{1,2})[:.](\d{2})$/.exec(tok);
        if (m) {
          var hh = parseInt(m[1], 10);
          var mm = parseInt(m[2], 10);
          if (mm > 59 && mm % 10 === 0) mm = 50; // e.g. 9:80 / 12:60 -> :50
          if (hh >= 1 && hh <= 23 && mm >= 0 && mm <= 59) times.push({ h: hh, m: mm });
        } else if (/^\d{3,4}$/.test(tok)) {
          var n = tok;
          var hh2 = parseInt(n.slice(0, n.length - 2), 10);
          var mm2 = parseInt(n.slice(-2), 10);
          if (mm2 > 59 && mm2 % 10 === 0) mm2 = 50;
          if (hh2 >= 1 && hh2 <= 12 && mm2 >= 0 && mm2 <= 59) times.push({ h: hh2, m: mm2 });
        }
      }

      times.sort(function (a, b) { return (a.h * 60 + a.m) - (b.h * 60 + b.m); });
      if (times.length >= 2 && (times[0].h * 60 + times[0].m) < (times[times.length - 1].h * 60 + times[times.length - 1].m)) {
        var s = times[0];
        var e = times[times.length - 1];
        cols.push({ sh: s.h, sm: s.m, eh: e.h, em: e.m, parsed: true });
      } else if (times.length >= 1) {
        var s1 = times[0];
        if (s1.m >= 40) {
          cols.push({ sh: s1.h, sm: 0, eh: s1.h, em: s1.m, parsed: true });
        } else {
          cols.push({ sh: s1.h, sm: s1.m, eh: s1.h, em: 50, parsed: true });
        }
      } else {
        // Fallback BUET default slot: 8:00 + c hours
        var fallbackH = (8 + c) > 12 ? (8 + c - 12) : (8 + c);
        cols.push({ sh: fallbackH, sm: 0, eh: fallbackH, em: 50, parsed: false });
      }
    }

    // Convert 12h PM hours (1..6) to 24h (13..18) cleanly
    var seenNoon = false;
    return cols.map(function (col) {
      var sh = col.sh;
      var eh = col.eh;
      if (sh === 12) seenNoon = true;
      if (sh >= 1 && sh <= 7 && (seenNoon || sh < 8)) sh += 12;
      if (eh >= 1 && eh <= 7 && (seenNoon || eh < 8)) eh += 12;
      if (eh < sh) eh += 12;
      return {
        start: String(sh).padStart(2, "0") + ":" + String(col.sm).padStart(2, "0"),
        end: String(eh).padStart(2, "0") + ":" + String(col.em).padStart(2, "0")
      };
    });
  }

  function parseDayRows(fullWords, dayCropResults, rowBounds, colBounds, scaleFull) {
    var numDayRows = rowBounds.length - 2;
    var dx1 = colBounds[0];
    var dx2 = colBounds[1];
    var days = new Array(numDayRows).fill(null);

    function matchDayText(txt) {
      var clean = txt.toLowerCase().replace(/[^a-z]/g, "");
      if (DAY_SHORT_MAP.hasOwnProperty(clean)) return DAY_SHORT_MAP[clean];
      if (clean.length >= 2 && DAY_SHORT_MAP.hasOwnProperty(clean.slice(0, 2))) {
        return DAY_SHORT_MAP[clean.slice(0, 2)];
      }
      return null;
    }

    for (var r = 0; r < numDayRows; r++) {
      var rTop = rowBounds[r + 1];
      var rBot = rowBounds[r + 2];

      // Check day crop OCR first
      var cropRes = dayCropResults && dayCropResults["day_" + r];
      if (cropRes && cropRes.words && cropRes.words.length) {
        var cropTxt = cropRes.words.map(function (w) { return w.text; }).join(" ");
        var d1 = matchDayText(cropTxt);
        if (d1 !== null) { days[r] = d1; continue; }
      }

      // Check full upscaled OCR words inside Day column
      var inCell = fullWords.filter(function (wd) {
        var cx = (wd.x + wd.w / 2) / scaleFull;
        var cy = (wd.y + wd.h / 2) / scaleFull;
        return cx >= dx1 && cx <= dx2 && cy >= rTop && cy <= rBot;
      });
      var cellTxt = inCell.map(function (w) { return w.text; }).join(" ");
      var d2 = matchDayText(cellTxt);
      if (d2 !== null) days[r] = d2;
    }

    // Fill any missing day rows sequentially using BUET week order [6,0,1,2,3,4,5]
    var anchorIdx = -1;
    for (var i = 0; i < days.length; i++) {
      if (days[i] !== null) { anchorIdx = i; break; }
    }
    if (anchorIdx !== -1) {
      var anchorPos = BUET_DAY_ORDER.indexOf(days[anchorIdx]);
      for (var i = 0; i < days.length; i++) {
        if (days[i] === null) {
          var targetPos = (anchorPos + (i - anchorIdx) + BUET_DAY_ORDER.length * 4) % BUET_DAY_ORDER.length;
          days[i] = BUET_DAY_ORDER[targetPos];
        }
      }
    } else {
      for (var i = 0; i < days.length; i++) {
        days[i] = BUET_DAY_ORDER[i % BUET_DAY_ORDER.length];
      }
    }
    return days;
  }

  function normalizeRoomToken(tok) {
    if (/^ccc$/i.test(tok)) return "ECE";
    // Fix common OCR errors on R235/R236/R237/R238/R627 etc.
    var m = /^[@©®R]([0-9S€éÉEeOoIlBZgz.]{3,4})$/i.exec(tok);
    if (m) {
      var fixed = m[1]
        .replace(/\./g, "")
        .replace(/[Ss]/g, "5")
        .replace(/[€éÉEe]/g, "6")
        .replace(/[Oo]/g, "0")
        .replace(/[Il]/g, "1")
        .replace(/B/g, "8")
        .replace(/[Zz]/g, "2")
        .replace(/g/g, "9");
      if (/^\d{3}$/.test(fixed)) return "R" + fixed;
    }
    return tok;
  }

  function normalizeNumSuffix(raw) {
    return raw
      .replace(/[sS]/g, "5")
      .replace(/[Oo]/g, "0")
      .replace(/[Il]/g, "1")
      .replace(/B/g, "8")
      .replace(/Z/g, "2");
  }

  function extractCourse(words, knownCourses) {
    // Build lookup by 3-digit course number for active/known courses
    var byNum = {};
    (knownCourses || []).forEach(function (c) {
      var m = /^([A-Z]+)\s+(\d{3}[A-Z]?)$/i.exec(c.code);
      if (m) {
        if (!byNum[m[2]]) byNum[m[2]] = [];
        byNum[m[2]].push(c.code);
      }
    });

    // Sort words reading order (line-grouped by y, then x)
    var sorted = words.slice().sort(function (a, b) {
      if (Math.abs(a.y - b.y) > Math.max(a.h, b.h) * 0.45) return a.y - b.y;
      return a.x - b.x;
    });
    var fullText = sorted.map(function (w) { return w.text; }).join(" ");

    // 1. Direct Dept + 3-digit match
    var deptRe = new RegExp("\\b(" + DEPT_CODES.join("|") + ")\\s*[-]?\\s*([0-9sSOIlBZ]{3}[A-Z]?)\\b", "i");
    var dm = deptRe.exec(fullText);
    var matchedCode = null;
    var courseY = null;
    var sectionTag = "";

    if (dm) {
      var dept = dm[1].toUpperCase();
      var num = normalizeNumSuffix(dm[2]).toUpperCase();
      if (/^\d{3}[A-Z]?$/.test(num)) {
        matchedCode = dept + " " + num;
      }
    } else {
      // 2. Fuzzy dept prefix (e.g. "ccc 20s" -> "EEE 205") matched against active semester numbers
      var fuzzRe = /\b([A-Za-z]{2,4})\s+([0-9sSOIlBZ]{3})\b/g;
      var fm;
      while ((fm = fuzzRe.exec(fullText)) !== null) {
        var prefix = fm[1].toUpperCase();
        var num2 = normalizeNumSuffix(fm[2]);
        if (prefix === "ECE" || prefix === "ROOM") continue; // Room code like ECE 633
        if (/^\d{3}$/.test(num2) && byNum[num2] && byNum[num2].length === 1) {
          matchedCode = byNum[num2][0];
          break;
        }
      }
    }

    // Check section tag like (H) or (S) right after course
    var secM = /\b\d{3}\s*\(([A-Z]{1,2})\)/i.exec(fullText);
    if (secM) sectionTag = secM[1].toUpperCase();

    // Estimate Y position of the course token inside cell
    if (matchedCode) {
      var targetNum = matchedCode.split(" ")[1];
      for (var i = 0; i < sorted.length; i++) {
        var normTok = normalizeNumSuffix(sorted[i].text.replace(/[^A-Za-z0-9]/g, ""));
        if (normTok === targetNum) {
          courseY = sorted[i].y + sorted[i].h / 2;
          break;
        }
      }
    }

    return {
      course: matchedCode,
      sectionTag: sectionTag,
      courseY: courseY,
      fullText: fullText,
      sorted: sorted
    };
  }

  function parseCellTokens(cell, cropWords, cropW, cropH, fullBoxWords, cellW, cellH, knownCourses, dayNum, periodTimes) {
    // Normalize words to fractional [0..1] cell coordinates so crop + full-image tokens combine cleanly
    function toNorm(words, W, H) {
      return (words || []).map(function (wd) {
        return {
          text: wd.text,
          nx: wd.x / Math.max(1, W),
          ny: wd.y / Math.max(1, H),
          ncx: (wd.x + wd.w / 2) / Math.max(1, W),
          ncy: (wd.y + wd.h / 2) / Math.max(1, H),
          x: wd.x, y: wd.y, w: wd.w, h: wd.h
        };
      });
    }

    var normCrop = toNorm(cropWords, cropW, cropH);
    var normFull = toNorm(fullBoxWords, cellW, cellH);
    if (!normCrop.length && !normFull.length) return null;

    var info = extractCourse(normCrop.length ? normCrop : normFull, knownCourses);
    if (!info.course && normCrop.length && normFull.length) {
      info = extractCourse(normFull, knownCourses);
    }
    if (!info.course) return null;

    // Combine full-image and crop consultation checks
    var fullTextCombined = (normCrop.map(function (w) { return w.text; }).join(" ") + " " +
      normFull.map(function (w) { return w.text; }).join(" "));
    var isConsultation = /\bconsult/i.test(fullTextCombined);

    function findSubgroup(list) {
      for (var i = 0; i < list.length; i++) {
        var wd = list[i];
        var raw = wd.text.replace(/\\/g, "/");
        raw = raw.replace(/\b([A-Za-z])[lI]\b/g, "$11").replace(/([A-Za-z])[lI]\//g, "$11/");
        if (/^[ABC][12](?:\/[ABC][12])?$/i.test(raw) && wd.nx < 0.45 && wd.ny < 0.48) {
          return raw.toUpperCase();
        }
      }
      return "";
    }
    var subgroup = findSubgroup(normFull) || findSubgroup(normCrop);

    var courseParts = info.course.split(" ");
    // Estimate normalized Y of course line inside whichever source found it
    var courseNormY = 0.52;
    if (info.courseY !== null) {
      courseNormY = info.courseY / Math.max(1, normCrop.length ? cropH : cellH);
    }

    function extractRoomTokens(list) {
      var tokens = [];
      var ordered = list.slice().sort(function (a, b) {
        return Math.abs(a.ny - b.ny) > 0.08 ? a.ny - b.ny : a.nx - b.nx;
      });
      for (var i = 0; i < ordered.length; i++) {
        var wd = ordered[i];
        var t = wd.text.trim();
        if (!t) continue;
        var tUpper = t.toUpperCase().replace(/[^A-Z0-9\/()]/g, "");
        if (!tUpper) continue;

        if (tUpper === courseParts[0] || normalizeNumSuffix(tUpper) === courseParts[1]) continue;
        if (info.sectionTag && tUpper === "(" + info.sectionTag + ")") continue;
        if (/^CONSULT/i.test(t)) continue;

        var tSub = t.replace(/\\/g, "/").replace(/\b([A-Za-z])[lI]\b/g, "$11").replace(/([A-Za-z])[lI]\//g, "$11/").toUpperCase();
        if (subgroup && (tSub === subgroup || /^[ABC][1LI][\/LI]?[ABC][12]$/.test(tUpper))) continue;

        if (isConsultation) {
          if (wd.ncy < 0.55 && wd.ncx > 0.65) {
            tokens.push(normalizeRoomToken(t));
          }
          continue;
        }

        // Room/Lab name ALWAYS sits in the top band (above course code & above 45% height), never bottom faculty row
        var isExplicitRoom = /^[@©®R][0-9S€éÉEeOoIlBZgz.]{3,4}$/i.test(t) || /^Lab$/i.test(t);
        if ((wd.ncy < 0.45 && wd.ncy < courseNormY - 0.04) || (isExplicitRoom && wd.ncy < 0.55)) {
          tokens.push(normalizeRoomToken(t));
        }
      }
      return tokens;
    }

    // Prefer crop room tokens when clean; merge/prefer full-image tokens if crop missed or had @ glitch
    var cropRoom = extractRoomTokens(normCrop).join(" ").replace(/\s+/g, " ").trim();
    var fullRoom = extractRoomTokens(normFull).join(" ").replace(/\s+/g, " ").trim();
    var place = cropRoom;
    if (!place || (/^@/.test(place) && /^R\d{3}$/.test(fullRoom)) || (fullRoom.length > place.length && !/[,\/]/.test(fullRoom))) {
      place = fullRoom || cropRoom;
    }
    if (!place && isConsultation) {
      var eceM = /\b(ECE|ME|CE)\s*(\d{3}[A-Z]?)\b/i.exec(fullTextCombined);
      if (eceM) place = eceM[1].toUpperCase() + " " + eceM[2].toUpperCase();
    }

    var tags = [];
    if (info.sectionTag) tags.push(info.sectionTag);
    if (subgroup) tags.push(subgroup);
    var fullPlace = place;
    if (tags.length) {
      fullPlace = fullPlace ? (fullPlace + " (" + tags.join(", ") + ")") : tags.join(", ");
    }
    if (isConsultation && !/consultation/i.test(fullPlace)) {
      fullPlace = fullPlace ? ("Consultation · " + fullPlace) : "Consultation";
    }

    var start = periodTimes[cell.colStart].start;
    var end = periodTimes[cell.colEnd].end;

    return {
      id: cell.id,
      course: info.course,
      day: dayNum,
      start: start,
      end: end,
      place: fullPlace,
      rawPlace: place,
      subgroup: subgroup,
      sectionTag: info.sectionTag,
      isConsultation: isConsultation,
      checked: !isConsultation
    };
  }

  function detectSemesterFromWords(words) {
    var txt = words.map(function (w) { return w.text; }).join(" ");
    var m = /\bL[- ]?([1-4])\s*\/?\s*T[- ]?([12])\b/i.exec(txt);
    if (m) return "L" + m[1] + "T" + m[2];
    return null;
  }

  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () { resolve({ img: img, dataUrl: ev.target.result }); };
        img.onerror = function () { reject(new Error("Could not decode the selected image.")); };
        img.src = ev.target.result;
      };
      reader.onerror = function () { reject(new Error("Failed reading image file.")); };
      reader.readAsDataURL(file);
    });
  }

  async function runOcrBackend(batchItems) {
    var invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
    if (!invoke) {
      throw new Error("Offline Windows OCR requires running inside the BUET EEE Workspace desktop app.");
    }
    var jsonStr = await invoke("ocr_routine_images", { items: batchItems });
    var parsed = JSON.parse(jsonStr);
    if (!Array.isArray(parsed)) parsed = parsed ? [parsed] : [];
    var byId = {};
    parsed.forEach(function (r) { byId[r.id] = r; });
    return byId;
  }

  function parseFromOcrBatch(grid, ocrById, knownCourses) {
    var scaleFull = 2;
    var fullRes = ocrById.full || { words: [] };
    var fullWords = fullRes.words || [];

    var detectedSem = detectSemesterFromWords(fullWords);
    var periodTimes = parsePeriodTimes(fullWords, grid.colBounds, grid.hdrTop, grid.hdrBot, grid.numPeriods, scaleFull);
    var dayMap = parseDayRows(fullWords, ocrById, grid.rowBounds, grid.colBounds, scaleFull);

    var entries = [];
    grid.cells.forEach(function (cell) {
      var cropRes = ocrById[cell.id];
      var cropWords = (cropRes && cropRes.words) ? cropRes.words : [];
      var cropW = cropRes ? cropRes.width : cell.w * 3;
      var cropH = cropRes ? cropRes.height : cell.h * 3;

      var fullBoxWords = fullWords.filter(function (wd) {
        var cx = (wd.x + wd.w / 2) / scaleFull;
        var cy = (wd.y + wd.h / 2) / scaleFull;
        return cx >= cell.x && cx <= cell.x + cell.w && cy >= cell.y && cy <= cell.y + cell.h;
      }).map(function (wd) {
        return {
          text: wd.text,
          x: wd.x / scaleFull - cell.x,
          y: wd.y / scaleFull - cell.y,
          w: wd.w / scaleFull,
          h: wd.h / scaleFull
        };
      });

      var parsed = parseCellTokens(cell, cropWords, cropW, cropH, fullBoxWords, cell.w, cell.h, knownCourses, dayMap[cell.dayRow], periodTimes);
      if (parsed) entries.push(parsed);
    });

    // Detect distinct individual subgroups (C1, C2, etc.)
    var groupSet = {};
    entries.forEach(function (e) {
      if (e.subgroup) {
        e.subgroup.split("/").forEach(function (g) {
          if (/^[ABC][12]$/.test(g)) groupSet[g] = true;
        });
      }
    });
    var groups = Object.keys(groupSet).sort();

    return {
      detectedSemester: detectedSem,
      periodCount: grid.numPeriods,
      dayRowCount: grid.numDayRows,
      groups: groups,
      entries: entries
    };
  }

  async function scanRoutineImageFile(file, knownCourses) {
    var loaded = await loadImageFromFile(file);
    var img = loaded.img;
    var srcCanvas = document.createElement("canvas");
    srcCanvas.width = img.naturalWidth;
    srcCanvas.height = img.naturalHeight;
    srcCanvas.getContext("2d").drawImage(img, 0, 0);

    var grid = detectGridGeometry(srcCanvas);
    if (!grid) {
      throw new Error("Could not detect a timetable grid in this image. Please upload a clear routine screenshot.");
    }

    var batch = [];
    batch.push(["full", renderUpscaledFullPng(img, 2)]);

    // Day row crops (helps read short 2-char day headers cleanly)
    for (var r = 0; r < grid.numDayRows; r++) {
      var dayRect = {
        x: grid.colBounds[0],
        y: grid.rowBounds[r + 1],
        w: grid.colBounds[1] - grid.colBounds[0],
        h: grid.rowBounds[r + 2] - grid.rowBounds[r + 1]
      };
      batch.push(["day_" + r, renderCellCropPng(srcCanvas, dayRect, 3, 24)]);
    }

    // Occupied sub-cell crops (3x scale + white border pad)
    for (var i = 0; i < grid.cells.length && batch.length < 78; i++) {
      batch.push([grid.cells[i].id, renderCellCropPng(srcCanvas, grid.cells[i], 3, 20)]);
    }

    var ocrById = await runOcrBackend(batch);
    var parsed = parseFromOcrBatch(grid, ocrById, knownCourses);
    parsed.previewDataUrl = loaded.dataUrl;
    return parsed;
  }

  var SCAN_DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var currentScanResult = null;
  var activeGroupFilter = "ALL";
  var includeConsultations = false;

  function setScanStatus(msg, isErr) {
    var el = document.getElementById("scan-status");
    if (!el) return;
    el.textContent = msg || "";
    el.className = isErr ? "scan-status error" : "scan-status";
  }

  function applyFiltersToEntries() {
    if (!currentScanResult) return;
    currentScanResult.entries.forEach(function (e) {
      if (e.isConsultation && !includeConsultations) {
        e.checked = false;
        return;
      }
      if (activeGroupFilter === "ALL") {
        e.checked = !e.isConsultation || includeConsultations;
        return;
      }
      if (!e.subgroup) {
        e.checked = !e.isConsultation || includeConsultations;
      } else {
        var parts = e.subgroup.split("/");
        e.checked = parts.indexOf(activeGroupFilter) !== -1;
      }
    });
  }

  function updateApplyButtonLabel() {
    var btn = document.getElementById("scan-apply-btn");
    if (!btn || !currentScanResult) return;
    var count = currentScanResult.entries.filter(function (e) { return e.checked; }).length;
    btn.textContent = "Add Selected (" + count + ") to Routine";
    btn.disabled = count === 0;
  }

  function renderScanReview() {
    var card = document.getElementById("scan-review-card");
    if (!card) return;
    if (!currentScanResult) {
      card.style.display = "none";
      return;
    }
    card.style.display = "block";

    var thumb = document.getElementById("scan-thumb");
    if (thumb && currentScanResult.previewDataUrl) {
      thumb.src = currentScanResult.previewDataUrl;
    }

    var hook = window.__BSD_ROUTINE_HOOK__;
    var courses = hook ? hook.getActiveCourses() : [];
    var classCount = currentScanResult.entries.filter(function (e) { return !e.isConsultation; }).length;
    var consultCount = currentScanResult.entries.filter(function (e) { return e.isConsultation; }).length;

    var summary = document.getElementById("scan-summary");
    if (summary) {
      var parts = [];
      if (currentScanResult.detectedSemester && hook) {
        parts.push(hook.getSemesterLabel(currentScanResult.detectedSemester));
      }
      parts.push(currentScanResult.periodCount + " periods · " + currentScanResult.dayRowCount + " days");
      parts.push(classCount + " class" + (classCount === 1 ? "" : "es") + " found");
      if (consultCount > 0) {
        parts.push(consultCount + " consultation" + (consultCount === 1 ? "" : "s") + " skipped by default");
      }
      summary.textContent = parts.join(" · ");
    }

    // Semester mismatch quick-switch button
    var semWrap = document.getElementById("scan-sem-switch");
    if (semWrap) {
      semWrap.textContent = "";
      if (
        hook &&
        currentScanResult.detectedSemester &&
        currentScanResult.detectedSemester !== hook.getActiveSemester()
      ) {
        var swBtn = document.createElement("button");
        swBtn.type = "button";
        swBtn.className = "scan-pill";
        swBtn.textContent = "Switch to " + hook.getSemesterLabel(currentScanResult.detectedSemester);
        swBtn.addEventListener("click", function () {
          hook.switchSemester(currentScanResult.detectedSemester);
          renderScanReview();
        });
        semWrap.appendChild(swBtn);
      }
    }

    // Toolbar: subgroup pills + consultations toggle
    var toolbar = document.getElementById("scan-toolbar");
    if (toolbar) {
      toolbar.textContent = "";
      if (currentScanResult.groups.length > 0) {
        var grpLbl = document.createElement("span");
        grpLbl.style.cssText = "font-size:.78rem;font-weight:700;color:var(--ink-gray,#475569);";
        grpLbl.textContent = "Group:";
        toolbar.appendChild(grpLbl);

        ["ALL"].concat(currentScanResult.groups).forEach(function (g) {
          var p = document.createElement("button");
          p.type = "button";
          p.className = "scan-pill" + (activeGroupFilter === g ? " active" : "");
          p.textContent = g === "ALL" ? "All Groups" : g;
          p.addEventListener("click", function () {
            activeGroupFilter = g;
            applyFiltersToEntries();
            renderScanReview();
          });
          toolbar.appendChild(p);
        });
      }

      if (consultCount > 0) {
        var cLbl = document.createElement("label");
        cLbl.className = "scan-toggle";
        var cChk = document.createElement("input");
        cChk.type = "checkbox";
        cChk.checked = includeConsultations;
        cChk.addEventListener("change", function () {
          includeConsultations = cChk.checked;
          applyFiltersToEntries();
          renderScanReview();
        });
        cLbl.appendChild(cChk);
        cLbl.appendChild(document.createTextNode("Include Consultations (" + consultCount + ")"));
        toolbar.appendChild(cLbl);
      }
    }

    // Table rows
    var tbody = document.getElementById("scan-tbody");
    if (tbody) {
      tbody.textContent = "";
      if (!currentScanResult.entries.length) {
        var emptyTr = document.createElement("tr");
        var emptyTd = document.createElement("td");
        emptyTd.colSpan = 6;
        emptyTd.style.cssText = "color:var(--ink-gray,#64748b);padding:12px;";
        emptyTd.textContent = "No class entries could be read from the detected grid.";
        emptyTr.appendChild(emptyTd);
        tbody.appendChild(emptyTr);
      }

      currentScanResult.entries.forEach(function (entry) {
        var tr = document.createElement("tr");
        if (entry.isConsultation) tr.className = "is-consult";

        // Checkbox
        var tdChk = document.createElement("td");
        var chk = document.createElement("input");
        chk.type = "checkbox";
        chk.checked = !!entry.checked;
        chk.addEventListener("change", function () {
          entry.checked = chk.checked;
          updateApplyButtonLabel();
        });
        tdChk.appendChild(chk);
        tr.appendChild(tdChk);

        // Course select
        var tdCourse = document.createElement("td");
        var selCourse = document.createElement("select");
        var hasExact = false;
        courses.forEach(function (c) {
          var opt = document.createElement("option");
          opt.value = c.code;
          opt.textContent = c.code;
          if (c.code === entry.course) {
            opt.selected = true;
            hasExact = true;
          }
          selCourse.appendChild(opt);
        });
        if (!hasExact) {
          var customOpt = document.createElement("option");
          customOpt.value = entry.course;
          customOpt.textContent = entry.course;
          customOpt.selected = true;
          selCourse.insertBefore(customOpt, selCourse.firstChild);
        }
        selCourse.addEventListener("change", function () { entry.course = selCourse.value; });
        tdCourse.appendChild(selCourse);
        tr.appendChild(tdCourse);

        // Day select
        var tdDay = document.createElement("td");
        var selDay = document.createElement("select");
        SCAN_DAY_NAMES.forEach(function (name, idx) {
          var opt = document.createElement("option");
          opt.value = String(idx);
          opt.textContent = name;
          if (idx === entry.day) opt.selected = true;
          selDay.appendChild(opt);
        });
        selDay.addEventListener("change", function () { entry.day = parseInt(selDay.value, 10); });
        tdDay.appendChild(selDay);
        tr.appendChild(tdDay);

        // Start
        var tdStart = document.createElement("td");
        var inpStart = document.createElement("input");
        inpStart.type = "time";
        inpStart.value = entry.start;
        inpStart.addEventListener("change", function () { entry.start = inpStart.value; });
        tdStart.appendChild(inpStart);
        tr.appendChild(tdStart);

        // End
        var tdEnd = document.createElement("td");
        var inpEnd = document.createElement("input");
        inpEnd.type = "time";
        inpEnd.value = entry.end;
        inpEnd.addEventListener("change", function () { entry.end = inpEnd.value; });
        tdEnd.appendChild(inpEnd);
        tr.appendChild(tdEnd);

        // Place
        var tdPlace = document.createElement("td");
        var inpPlace = document.createElement("input");
        inpPlace.type = "text";
        inpPlace.value = entry.place || "";
        inpPlace.addEventListener("input", function () { entry.place = inpPlace.value; });
        tdPlace.appendChild(inpPlace);
        tr.appendChild(tdPlace);

        tbody.appendChild(tr);
      });
    }

    updateApplyButtonLabel();
    var shareBtn = document.getElementById("scan-share-btn");
    if (shareBtn) shareBtn.hidden = !(window.SECTION_FEED && window.SECTION_FEED.isJoined && window.SECTION_FEED.isJoined());
  }

  // CR: send the whole scanned routine (every lab subgroup, no consultations) to the section.
  // Each member's planner keeps the whole-section classes and their own subgroup's labs.
  async function shareScanWithSection() {
    if (!currentScanResult || !window.SECTION_FEED || !window.SECTION_FEED.shareRoutine) return;
    var hook = window.__BSD_ROUTINE_HOOK__;
    var term = hook ? hook.getActiveSemester() : "";
    var entries = currentScanResult.entries
      .filter(function (e) { return !e.isConsultation && e.course; })
      .map(function (e) {
        return { course: e.course, day: e.day, start: e.start, end: e.end, place: e.place || "", subgroup: e.subgroup || "" };
      });
    if (!entries.length) { setScanStatus("No classes to share.", true); return; }
    var label = hook ? hook.getSemesterLabel(term) : term;
    if (!confirm("Share " + entries.length + " classes as the " + label + " routine for your whole section? Everyone who has joined gets them, filtered to their lab subgroup.")) return;
    try {
      setScanStatus("Sharing with your section…", false);
      var res = await window.SECTION_FEED.shareRoutine(term, entries);
      if (res) setScanStatus("Shared " + entries.length + " classes with " + (res.section || "your section") + ".", false);
      else setScanStatus("", false);
    } catch (err) {
      setScanStatus(err && err.message ? err.message : String(err), true);
    }
  }

  async function handleRoutineImageFile(file) {
    if (!file || !file.type.startsWith("image/")) {
      setScanStatus("Please choose an image file (PNG, JPG, WebP).", true);
      return;
    }
    setScanStatus("Scanning timetable grid & reading classes offline...", false);
    try {
      var hook = window.__BSD_ROUTINE_HOOK__;
      var known = hook ? hook.getActiveCourses() : [];
      var result = await scanRoutineImageFile(file, known);
      currentScanResult = result;
      activeGroupFilter = "ALL";
      includeConsultations = false;
      applyFiltersToEntries();
      renderScanReview();
      setScanStatus("Scan complete. Review detected entries below and click Add Selected.", false);
    } catch (err) {
      setScanStatus(err && err.message ? err.message : String(err), true);
    }
  }

  function extractClipboardImage(clipboardData) {
    if (!clipboardData) return null;
    if (clipboardData.items) {
      for (var i = 0; i < clipboardData.items.length; i++) {
        var it = clipboardData.items[i];
        if (it.kind === "file" && it.type && it.type.indexOf("image/") === 0) {
          var f = it.getAsFile();
          if (f) return f;
        }
      }
    }
    if (clipboardData.files) {
      for (var j = 0; j < clipboardData.files.length; j++) {
        if (clipboardData.files[j].type && clipboardData.files[j].type.indexOf("image/") === 0) {
          return clipboardData.files[j];
        }
      }
    }
    return null;
  }

  async function readClipboardImageButton() {
    if (!navigator.clipboard || typeof navigator.clipboard.read !== "function") {
      setScanStatus("Clipboard button unavailable here — press Ctrl+V on the Routine tab to paste.", false);
      return;
    }
    try {
      var clipItems = await navigator.clipboard.read();
      for (var i = 0; i < clipItems.length; i++) {
        var types = clipItems[i].types || [];
        for (var j = 0; j < types.length; j++) {
          if (types[j].indexOf("image/") === 0) {
            var blob = await clipItems[i].getType(types[j]);
            if (blob) {
              await handleRoutineImageFile(blob);
              return;
            }
          }
        }
      }
      setScanStatus("No image found in clipboard. Copy or snip an image first, then press Ctrl+V or click Paste Image.", true);
    } catch (err) {
      setScanStatus("Press Ctrl+V on the Routine tab to paste a copied image.", false);
    }
  }

  function initRoutineScannerUI() {
    var input = document.getElementById("routine-image-input");
    var chooseBtn = document.getElementById("scan-choose-btn");
    var pasteBtn = document.getElementById("scan-paste-btn");
    var dropzone = document.getElementById("scan-dropzone");
    var applyBtn = document.getElementById("scan-apply-btn");
    var shareScanBtn = document.getElementById("scan-share-btn");
    if (shareScanBtn) shareScanBtn.addEventListener("click", function () { shareScanWithSection(); });
    var dismissBtn = document.getElementById("scan-dismiss-btn");
    var replaceChk = document.getElementById("scan-replace-chk");

    if (chooseBtn && input) {
      chooseBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        input.click();
      });
    }
    if (pasteBtn) {
      pasteBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        readClipboardImageButton();
      });
    }
    document.addEventListener("paste", function (ev) {
      var routineView = document.getElementById("view-routine");
      var isRoutineVisible = routineView && routineView.classList.contains("active");
      if (!isRoutineVisible) return;
      var imgFile = extractClipboardImage(ev.clipboardData);
      if (!imgFile) return;
      ev.preventDefault();
      handleRoutineImageFile(imgFile);
    });
    if (dropzone && input) {
      dropzone.addEventListener("click", function (ev) {
        if (ev.target === input) return;
        input.click();
      });
      dropzone.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          input.click();
        }
      });
      dropzone.addEventListener("dragover", function (ev) {
        ev.preventDefault();
        dropzone.classList.add("drag-over");
      });
      dropzone.addEventListener("dragleave", function () {
        dropzone.classList.remove("drag-over");
      });
      dropzone.addEventListener("drop", function (ev) {
        ev.preventDefault();
        dropzone.classList.remove("drag-over");
        if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) {
          handleRoutineImageFile(ev.dataTransfer.files[0]);
        }
      });
    }
    if (input) {
      input.addEventListener("change", function () {
        if (input.files && input.files.length) {
          handleRoutineImageFile(input.files[0]);
          input.value = "";
        }
      });
    }
    if (applyBtn) {
      applyBtn.addEventListener("click", function () {
        if (!currentScanResult) return;
        var selected = currentScanResult.entries.filter(function (e) { return e.checked; });
        var hook = window.__BSD_ROUTINE_HOOK__;
        if (hook && hook.importBatch) {
          var replace = !!(replaceChk && replaceChk.checked);
          var count = hook.importBatch(selected, replace);
          currentScanResult = null;
          renderScanReview();
          if (replaceChk) replaceChk.checked = false;
          setScanStatus("Added " + count + " routine entr" + (count === 1 ? "y" : "ies") + " to your timetable.", false);
        }
      });
    }
    if (dismissBtn) {
      dismissBtn.addEventListener("click", function () {
        currentScanResult = null;
        renderScanReview();
        setScanStatus("");
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initRoutineScannerUI);
  } else {
    initRoutineScannerUI();
  }
})();
