"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { create, parse } = require("../web/scripts/numlab-lang");

function run(source) {
  const result = create().run(source);
  assert.equal(result.err, "");
  return {
    ...result,
    values: Object.fromEntries(result.vars.map(({ name, value }) => [name, value])),
  };
}

test("matrix access is column-major and supports end, colon, logical selectors and deletion", () => {
  const { values } = run(`
A = [1 2; 3 4];
linear = A([2 3]);
col = A(:,end);
range = 1:2:7;
selected = range(range>3);
range(end+2) = 11;
range(2) = [];
A(:,2) = [];
A(3,2) = 9;
`);
  assert.deepEqual(values, {
    A: "    1    0\n    3    0\n    0    9", linear: "    3    2", col: "    2\n    4",
    range: "    1    5    7    0    11", selected: "    5    7"
  });
});

test("cells, character vectors, strings, nested fields, and complex transpose", () => {
  const { values } = run(`
c = {2,'lab'; 3,"report"};
a = c{2,1};
subset = c(:,2);
s.lab.ready = true;
field = s.lab.ready;
chars = 'notes';
tail = chars(3:end);
z = [1+2i 3i];
conjugate = z';
transposeOnly = z.';
`);
  assert.equal(values.a, "3");
    assert.equal(values.subset, '  2×1 cell array\n       {' + "'lab'" + '}\n    {"report"}');
  assert.equal(values.field, "1");
  assert.equal(values.tail, "'tes'");
  assert.match(values.conjugate, /1\.0000 - 2\.0000i\n    0\.0000 - 3\.0000i/);
  assert.match(values.transposeOnly, /1\.0000 \+ 2\.0000i\n    0\.0000 \+ 3\.0000i/);
});

test("output aligns matrix columns and respects suppression, comma, comments and ans", () => {
  const { out } = run(`%{
 ignored
%}
x=5, [2 100; 30 4]
hidden = 2; % hide output
x + ...
  1
`);
  assert.equal(out, "x = 5\nans =\n\n     2    100\n    30      4\nans = 6\n");
});

test("backslash solves multiple right hand sides and rectangular systems", () => {
  const { values } = run(String.raw`A=[2 1;1 3]; x=A\[5;10]; I=A\A; ls=[1 0; 1 1; 1 2]\[1; 3; 5];`);
  assert.ok(Math.abs(Number(values.x.trim().split(/\s+/)[0]) - 1) < 1e-8);
  assert.equal(values.I, "    1    0\n    0    1");
  const ls = values.ls.trim().split(/\s+/).map(Number);
  assert.ok(Math.abs(ls[0] - 1) < 1e-8 && Math.abs(ls[1] - 2) < 1e-8);
});

test("eig, roots, polyfit/polyval, and FFT", () => {
  const { values } = run(`
A = [2 1;1 2];
[V,D] = eig(A);
ev = eig(A);
residual = norm(A*V-V*D);
r = sort(roots([1 -5 6]));
p = polyfit(0:4, (0:4).^2 + 2, 2);
val = polyval(p,3);
F = fft([1 0 0 0]);
`);
  assert.equal(values.ev, "    1\n    3");
  assert.equal(values.D, "    1    0\n    0    3");
  assert.ok(Number(values.residual) < 1e-9);
  const rr = values.r.trim().split(/\s+/).map(Number);
  assert.ok(Math.abs(rr[0] - 2) < 1e-8 && Math.abs(rr[1] - 3) < 1e-8);
  assert.ok(Math.abs(Number(values.val) - 11) < 1e-9);
  assert.equal(values.F, "    1.0000    1.0000    1.0000    1.0000");
});

test("adaptive ode45, integral and fzero accept function handles", () => {
  const { values } = run(`
[t,y] = ode45(@(t,y) -y, [0 1], 1);
last = y(end);
area = integral(@(x) x^2,0,1);
root = fzero(@(x) x^2-2,[0 2]);
`);
  assert.ok(Math.abs(Number(values.last) - Math.exp(-1)) < 1e-4);
  assert.ok(Math.abs(Number(values.area) - 1 / 3) < 1e-4);
  assert.ok(Math.abs(Number(values.root) - Math.SQRT2) < 1e-4);
});

test("anonymous functions capture values and local functions provide multiple outputs", () => {
  const { values } = run(`
scale = 3;
f = @(x) scale*x;
scale = 6;
closure = f(2);
trig = @sin;
wave = trig(pi/2);
[first,second] = pair(7);
function [a,b] = pair(x)
    a = x + nargin;
    b = x * nargout;
end
`);
  assert.equal(values.closure, "6");
  assert.equal(values.wave, "1");
  assert.equal(values.first, "8");
  assert.equal(values.second, "14");
});

test("control flow includes for over columns, while, switch string cases, and catch", () => {
  const { values } = run(`
s = 0;
for a = [1 2 3;4 5 6]
  if a(1) == 2
    continue
  elseif a(1) > 2
    break
  else
    s = sum(a);
  end
end
while s < 8
  s = s+1;
end
switch "two"
case "one"
  n = 1;
case {'two','second'}
  n = 2;
otherwise
  n = 0;
end
try
  unknown();
catch ex
  message = ex.message;
end
`);
  assert.equal(values.s, "8");
  assert.equal(values.n, "2");
  assert.match(values.message, /Line \d+: ''unknown'' undefined/);
  assert.match(create().run("foo(2)", 4).err, /Line 5: 'foo' undefined/);
  assert.throws(() => parse("a=[1 2"), /Line 1: Expected \]/);
});

test("figure, subplot, plot specs, labels and axis settings are returned as data", () => {
  const { plots } = run(`
figure(2);
subplot(2,1,1);
semilogx([1 10],[0 -20],'r--');
hold on
plot([1 10],[1 2],'bo');
title('Response'); ylabel('Magnitude'); xlim([1 10]);
legend('First','Second');
grid on
subplot(2,1,2);
stem([1 2],[5 6]);
axis([0 3 0 8]);
`);
  assert.equal(plots.length, 1);
  const [figure] = plots;
  assert.equal(figure.id, 2);
  assert.deepEqual(figure.grid, [2, 1]);
  assert.deepEqual(figure.axes[1].series, [
    { kind: "semilogx", spec: "r--", x: [1, 10], y: [0, -20] },
    { kind: "plot", spec: "bo", x: [1, 10], y: [1, 2] },
  ]);
  assert.equal(figure.axes[1].title, "Response");
  assert.equal(figure.axes[1].ylabel, "Magnitude");
  assert.equal(figure.axes[1].grid, true);
  assert.deepEqual(figure.axes[1].legend, ["First", "Second"]);
  assert.deepEqual(figure.axes[2].ylim, [0, 8]);
});
