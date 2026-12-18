"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../web/scripts/numlab-lang");

function run(source) {
  const result = create().run(source);
  assert.equal(result.err, "");
  return {
    ...result,
    values: Object.fromEntries(result.vars.map(({ name, value }) => [name, value])),
  };
}

test("display follows MATLAB format short for scalars", () => {
  const { values } = run(`
x = pi;
y = 5;
z = 1e-5;
w = 123456.789;
e = [];
`);
  assert.equal(values.x, "3.1416");
  assert.equal(values.y, "5");
  assert.equal(values.z, "1.0000e-05");
  assert.equal(values.w, "1.2346e+05");
  assert.equal(values.e, "[]");
});

test("matrices use padded columns, integer values and a common scale factor", () => {
  const { values } = run(`
m = [1.5 2; 1000.25 3];
q = [1 2 3]/7;
k = [1 2; 3 4];
`);
  assert.match(values.m, /1\.0e\+03 \*/);
  assert.match(values.m, /0\.0015\s+0\.0020/);
  assert.match(values.m, /1\.0003\s+0\.0030/);
  assert.equal(values.q, "    0.1429    0.2857    0.4286");
  assert.equal(values.k, "    1    2\n    3    4");
});

test("logical, cell, struct, char and complex displays match MATLAB", () => {
  const { values } = run(`
L = [true false; false true];
c = {[1] 'a'};
st.a = 1; st.b = 'x';
s = 'hi';
cc = 3+4i;
`);
  assert.equal(values.L, "    1    0\n    0    1");
  assert.equal(values.c, "  1×2 cell array\n    {[1]}    {'a'}");
  assert.equal(values.st, "  struct with fields:\n\n    a: 1\n    b: 'x'");
  assert.equal(values.s, "'hi'");
  assert.equal(values.cc, "3.0000 + 4.0000i");
});

test("format long and format short change displayed precision", () => {
  assert.equal(run("format long;\np = pi;").values.p, "3.14159265358979");
  assert.equal(run("format short;\np = pi;").values.p, "3.1416");
});

test("bare-word command syntax parses without parens", () => {
  run(`
hold on
grid on
clc
figure
close all
format short
`);
});

test("integer classes saturate, round and report their class", () => {
  const { values } = run(`
k = class(int8(5));
sat = int8(200);
d = double(single(3));
lg = logical(2);
ch = char(65);
`);
  assert.equal(values.k, "'int8'");
  assert.equal(values.sat, "127");
  assert.equal(values.d, "3");
  assert.equal(values.lg, "1");
  assert.equal(values.ch, "'A'");
});

test("svd returns singular values or the full U, S, V triple", () => {
  const { values } = run(`
s = svd([3 0; 0 4]);
[U, S, V] = svd([3 0; 0 4]);
`);
  assert.equal(values.s, "    4\n    3");
  assert.equal(values.S, "    4    0\n    0    3");
});

test("unique returns sorted values with first and occurrence indices", () => {
  const { values } = run("[C, ia, ic] = unique([3 1 3 2]);");
  assert.equal(values.C, "    1    2    3");
  assert.equal(values.ia, "    2\n    4\n    1");
  assert.equal(values.ic, "    3\n    1\n    3\n    2");
});

test("magic(3) matches the MATLAB magic square", () => {
  const { values } = run("s = magic(3);");
  assert.equal(values.s, "    8    1    6\n    3    5    7\n    4    9    2");
});

test("filter implements the IIR recursion 1, 0.5, 0.25", () => {
  const { values } = run("f = filter([1], [1 -0.5], [1 0 0]);");
  assert.equal(values.f, "    1.0000    0.5000    0.2500");
});

test("step and lsim simulate first-order plants", () => {
  const { values } = run("[y, t] = step(tf(1, [1 1]));");
  assert.match(values.y, /0\.6247/);
  assert.match(values.y, /0\.6376/);
  assert.match(values.t, /1\.0150/);
  const { values: u } = run("r = lsim(tf(1, [1 1]), [1 1 1], [0 0.5 1]);");
  assert.equal(u.r, "    0.0000\n    0.3935\n    0.6321");
});

test("feedback closes unity loops and pole/zero/dcgain read the algebra", () => {
  const { values } = run(`
sys = feedback(tf(1, [1 0]), 1);
p = pole(sys);
z = zero(tf([1 2], [1 1]));
g = dcgain(tf(1, [1 1]));
`);
  assert.match(values.sys, /s \+ 1/);
  assert.match(values.sys, /Continuous-time transfer function/);
  assert.equal(values.p, "-1");
  assert.equal(values.z, "-2");
  assert.equal(values.g, "1");
});

test("bode returns magnitude, phase and frequency grids", () => {
  const { values } = run("[mag, phase, w] = bode(tf(1, [1 1]));");
  assert.match(values.mag, /0\.7071/);
  assert.match(values.phase, /-45\.0000/);
  assert.match(values.w, /10\.0000$/);
});

test("number theory helpers return known values", () => {
  const { values } = run(`
g = gcd(12, 18);
p = primes(20);
ip = isprime(97);
h = hypot(3, 4);
fc = factorial(5);
nc = nchoosek(5, 2);
`);
  assert.equal(values.g, "6");
  assert.equal(values.p, "    2    3    5    7    11    13    17    19");
  assert.equal(values.ip, "1");
  assert.equal(values.h, "5");
  assert.equal(values.fc, "120");
  assert.equal(values.nc, "10");
});

test("base conversions and bit operations work on integers", () => {
  const { values } = run(`
b = dec2bin(10);
d = bin2dec('1010');
h = dec2hex(255);
x = hex2dec('FF');
ba = bitand(12, 10);
bo = bitor(12, 10);
bx = bitxor(12, 10);
bs = bitshift(8, 2);
`);
  assert.equal(values.b, "'1010'");
  assert.equal(values.d, "10");
  assert.equal(values.h, "'FF'");
  assert.equal(values.x, "255");
  assert.equal(values.ba, "8");
  assert.equal(values.bo, "14");
  assert.equal(values.bx, "6");
  assert.equal(values.bs, "32");
});

test("text helpers convert, join and search", () => {
  const { values } = run(`
i2s = int2str(42);
sj = strjoin(['a' 'b' 'c'], '-');
ct = contains('hello', 'ell');
n = num2str(pi);
n3 = num2str(3.14159, 3);
`);
  assert.equal(values.i2s, "'42'");
  assert.equal(values.sj, "'a-b-c'");
  assert.equal(values.ct, "1");
  assert.equal(values.n, "'3.1416'");
  assert.equal(values.n3, "'3.14'");
});

test("cell and array mapping plus fminsearch find the minimum", () => {
  const { values } = run(`
cm = cell2mat({[1 2]; [3 4]});
cf = cellfun(@(x) x*2, {1, 2});
af = arrayfun(@(x) x+1, [10 20]);
fm = fminsearch(@(x) (x(1)-3)^2 + (x(2)+1)^2, [0; 0]);
`);
  assert.equal(values.cm, "    1    2\n    3    4");
  assert.equal(values.cf, "    2    4");
  assert.match(values.af, /11\s+21/);
  assert.match(values.fm, /3\.0000/);
  assert.match(values.fm, /-1\.0000/);
});

test("histograms, sets and accumulators match known counts", () => {
  const { values } = run(`
hc = histcounts([1.2 2.3 3.4 4.5], [1 2 3 4 5]);
ac = accumarray([1; 1; 2], [10; 20; 5]);
sr = sortrows([3 1; 1 2]);
im = ismember([1 3 5], [1 5]);
sd = setdiff([1 2 3], [2]);
u3 = union([1 2], [2 3]);
i3 = intersect([1 2], [2 3]);
nn = nnz([0 1 0 5]);
`);
  assert.equal(values.hc, "    1    1    1    1");
  assert.match(values.ac, /30/);
  assert.equal(values.sr, "    1    2\n    3    1");
  assert.equal(values.im, "    1    0    1");
  assert.equal(values.sd, "    1    3");
  assert.equal(values.u3, "    1    2    3");
  assert.equal(values.i3, "2");
  assert.equal(values.nn, "2");
});

test("signal helpers and array reshaping return known values", () => {
  const { values } = run(`
hv = heaviside(0);
sc = sinc(0);
mg = meshgrid(1:2, 3:4);
cp = cumprod([1 2 3 4]);
rt = rot90([1 2; 3 4]);
cs = circshift([1 2 3], 1);
fs = fftshift([1 2 3 4 5]);
gr = gradient([1 4 9]);
ri = randi(10);
`);
  assert.equal(values.hv, "0.5000");
  assert.equal(values.sc, "1");
  assert.equal(values.mg, "    1    2\n    1    2");
  assert.equal(values.cp, "    1    2    6    24");
  assert.equal(values.rt, "    2    4\n    1    3");
  assert.equal(values.cs, "    3    1    2");
  assert.equal(values.fs, "    4    5    1    2    3");
  assert.equal(values.gr, "    3    4    5");
  assert.match(values.ri, /^[0-9]+$/);
});

test("input is an error outside the UI", () => {
  const result = create().run("v = input('x = ');");
  assert.match(result.err, /input/i);
});

test("step and bode draw into the current subplot axes without new figures", () => {
  const { plots } = run(`
subplot(2, 1, 1);
step(tf(1, [1 2 1]));
title('Step');
subplot(2, 1, 2);
bode(tf(1, [1 1]));
`);
  assert.equal(plots.length, 1);
  const [fig] = plots;
  assert.deepEqual(fig.grid, [2, 1]);
  assert.equal(fig.axes[1].title, "Step");
  assert.equal(fig.axes[1].series.length, 1);
  assert.equal(fig.axes[1].series[0].kind, "plot");
  const stepY = fig.axes[1].series[0].y;
  assert.equal(stepY[0], 0);
  assert.ok(stepY.at(-1) > 0.9 && stepY.at(-1) <= 1.0001);
  assert.equal(fig.axes[2].series.length, 1);
  assert.equal(fig.axes[2].series[0].kind, "semilogx");
  const { x, y } = fig.axes[2].series[0];
  const at1 = x.indexOf(1);
  assert.ok(at1 >= 0, "frequency grid includes 1 rad/s");
  assert.ok(Math.abs(y[at1] + 3.0103) < 1e-3, `magnitude at 1 rad/s was ${y[at1]}`);
});

test("figure then step still opens a fresh figure with title", () => {
  const { plots } = run(`
figure;
step(tf(1, [1 1]));
`);
  assert.equal(plots.length, 1);
  assert.equal(plots[0].axes[1].title, "Step response");
  assert.equal(plots[0].axes[1].series[0].kind, "plot");
});

test("step without any prior figure auto-creates one", () => {
  const { plots } = run("step(tf(1, [1 1]));");
  assert.equal(plots.length, 1);
  assert.equal(plots[0].axes[1].series.length, 1);
});

test("hold on keeps multiple curves in one subplot axes", () => {
  const { plots } = run(`
subplot(2, 1, 1);
step(tf(1, [1 1]));
hold on;
impulse(tf(1, [1 1]));
`);
  assert.equal(plots.length, 1);
  assert.equal(plots[0].axes[1].series.length, 2);
  assert.equal(plots[0].axes[1].series[0].kind, "plot");
  assert.equal(plots[0].axes[1].series[1].kind, "plot");
});

test("bode on a fresh figure keeps the magnitude and phase split", () => {
  const { plots } = run("figure; bode(tf(1, [1 1]));");
  assert.equal(plots.length, 1);
  const [fig] = plots;
  assert.deepEqual(fig.grid, [2, 1]);
  assert.equal(fig.axes[1].series[0].kind, "semilogx");
  assert.equal(fig.axes[2].series[0].kind, "semilogx");
  const { x, y } = fig.axes[2].series[0];
  const at1 = x.indexOf(1);
  assert.ok(at1 >= 0);
  assert.ok(Math.abs(y[at1] + 45) < 1e-3, `phase at 1 rad/s was ${y[at1]}`);
});
