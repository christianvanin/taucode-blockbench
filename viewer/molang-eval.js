// CSP-safe Molang expression evaluator (no eval / no new Function)
(function (global) {
  "use strict";
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;
  const MATH_FUNCS = {
    sin: (x) => Math.sin(x * DEG2RAD), cos: (x) => Math.cos(x * DEG2RAD),
    abs: (x) => Math.abs(x), floor: (x) => Math.floor(x), ceil: (x) => Math.ceil(x),
    round: (x) => Math.round(x), sqrt: (x) => Math.sqrt(Math.max(0, x)),
    pow: (a, b) => Math.pow(a, b), min: (a, b) => Math.min(a, b), max: (a, b) => Math.max(a, b),
    mod: (a, b) => (b === 0 ? 0 : a % b), clamp: (v, lo, hi) => Math.min(Math.max(v, lo), hi),
    lerp: (a, b, t) => a + (b - a) * t, atan2: (y, x) => Math.atan2(y, x) * RAD2DEG,
    asin: (x) => Math.asin(Math.min(1, Math.max(-1, x))) * RAD2DEG,
    acos: (x) => Math.acos(Math.min(1, Math.max(-1, x))) * RAD2DEG,
    exp: (x) => Math.exp(x), ln: (x) => Math.log(Math.max(1e-9, x)),
  };
  function tokenize(expr) {
    const tokens = [];
    let i = 0;
    const n = expr.length;
    while (i < n) {
      const ch = expr[i];
      if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") { i++; continue; }
      if ((ch >= "0" && ch <= "9") || (ch === "." && i + 1 < n && expr[i + 1] >= "0" && expr[i + 1] <= "9")) {
        let start = i;
        while (i < n && ((expr[i] >= "0" && expr[i] <= "9") || expr[i] === ".")) i++;
        if (i < n && (expr[i] === "e" || expr[i] === "E")) {
          i++;
          if (i < n && (expr[i] === "+" || expr[i] === "-")) i++;
          while (i < n && expr[i] >= "0" && expr[i] <= "9") i++;
        }
        tokens.push({ type: "num", value: parseFloat(expr.slice(start, i)) });
        continue;
      }
      if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
        let start = i;
        while (i < n && ((expr[i] >= "a" && expr[i] <= "z") || (expr[i] >= "A" && expr[i] <= "Z") || (expr[i] >= "0" && expr[i] <= "9") || expr[i] === "_" || expr[i] === ".")) i++;
        tokens.push({ type: "id", value: expr.slice(start, i).toLowerCase() });
        continue;
      }
      if ("+-*/(),".includes(ch)) { tokens.push({ type: "op", value: ch }); i++; continue; }
      i++;
    }
    return tokens;
  }
  function evalMolang(input, animTime) {
    if (typeof input === "number") return Number.isFinite(input) ? input : 0;
    if (input === null || input === undefined) return 0;
    const raw = String(input).trim();
    if (!raw) return 0;
    const direct = Number(raw);
    if (Number.isFinite(direct)) return direct;
    const tokens = tokenize(raw);
    let pos = 0;
    const peek = () => tokens[pos] || null;
    const consume = () => tokens[pos++];
    function parseExpr() {
      let left = parseTerm();
      while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
        const op = consume().value;
        const right = parseTerm();
        left = op === "+" ? left + right : left - right;
      }
      return left;
    }
    function parseTerm() {
      let left = parseUnary();
      while (peek() && peek().type === "op" && (peek().value === "*" || peek().value === "/")) {
        const op = consume().value;
        const right = parseUnary();
        left = op === "*" ? left * right : right === 0 ? 0 : left / right;
      }
      return left;
    }
    function parseUnary() {
      if (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
        const op = consume().value;
        const val = parseUnary();
        return op === "-" ? -val : val;
      }
      return parsePrimary();
    }
    function parsePrimary() {
      const tok = peek();
      if (!tok) return 0;
      if (tok.type === "num") { consume(); return tok.value; }
      if (tok.type === "op" && tok.value === "(") {
        consume();
        const val = parseExpr();
        if (peek() && peek().type === "op" && peek().value === ")") consume();
        return val;
      }
      if (tok.type === "id") {
        const name = consume().value;
        if (peek() && peek().type === "op" && peek().value === "(") {
          consume();
          const args = [];
          if (!(peek() && peek().type === "op" && peek().value === ")")) {
            args.push(parseExpr());
            while (peek() && peek().type === "op" && peek().value === ",") { consume(); args.push(parseExpr()); }
          }
          if (peek() && peek().type === "op" && peek().value === ")") consume();
          const fnKey = name.startsWith("math.") ? name.slice(5) : name;
          const fn = MATH_FUNCS[fnKey];
          return fn ? fn(...args) : 0;
        }
        if (name === "query.anim_time" || name === "q.anim_time" || name === "query.life_time" || name === "q.life_time" || name === "time") return animTime || 0;
        if (name === "math.pi" || name === "pi") return Math.PI;
        return 0;
      }
      consume();
      return 0;
    }
    try { const res = parseExpr(); return Number.isFinite(res) ? res : 0; } catch { return 0; }
  }
  global.BBMolang = { eval: evalMolang };
})(window);
