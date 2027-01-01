/**
 * ForgeScript: Safe sandboxed scripting language interpreter.
 * Zero eval() or new Function() — pure TypeScript tokenizer, parser, and step-bounded evaluator!
 */

export interface ScriptContext {
  time: number;
  dt: number;
  pos: [number, number, number];
  rot: [number, number, number];
  vel: [number, number, number];
  speed: number;
  hp: number;
  active: boolean;
  progress: number;
  state: Record<string, number | string | boolean>;
  event: string;
}

export type ScriptCommand =
  | { kind: 'move'; dx: number; dy: number; dz: number }
  | { kind: 'rotate'; rx: number; ry: number; rz: number }
  | { kind: 'setPos'; x: number; y: number; z: number }
  | { kind: 'setScale'; s: number }
  | { kind: 'setState'; key: string; val: number | string | boolean }
  | { kind: 'impulse'; vx: number; vy: number; vz: number }
  | { kind: 'setPartRot'; role: string; rx: number; ry: number; rz: number }
  | { kind: 'spawnSpark'; count: number }
  | { kind: 'playTone'; freq: number; dur: number }
  | { kind: 'setStatus'; label: string }
  | { kind: 'log'; message: string }
  | { kind: 'broadcast'; event: string; val: string | number | boolean };

export interface ScriptRunResult {
  commands: ScriptCommand[];
  logs: string[];
  error: string | null;
  stepsUsed: number;
}

type TokenType =
  | 'num'
  | 'str'
  | 'id'
  | 'kw'
  | 'op'
  | 'lp'
  | 'rp'
  | 'lb'
  | 'rb'
  | 'comma'
  | 'dot'
  | 'semi'
  | 'eof';

interface Token {
  type: TokenType;
  val: string;
  line: number;
}

const KEYWORDS = new Set(['let', 'if', 'else', 'on', 'true', 'false']);

export function tokenize(code: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;

  while (i < code.length) {
    const ch = code[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    // Line comments
    if (ch === '/' && code[i + 1] === '/') {
      while (i < code.length && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '#') {
      while (i < code.length && code[i] !== '\n') i++;
      continue;
    }
    // Strings
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = '';
      while (i < code.length && code[i] !== quote) {
        if (code[i] === '\\' && i + 1 < code.length) {
          i++;
        }
        str += code[i++];
      }
      i++;
      tokens.push({ type: 'str', val: str, line });
      continue;
    }
    // Numbers
    if ((ch >= '0' && ch <= '9') || (ch === '.' && code[i + 1] >= '0' && code[i + 1] <= '9')) {
      let num = '';
      while (i < code.length && ((code[i] >= '0' && code[i] <= '9') || code[i] === '.')) {
        num += code[i++];
      }
      tokens.push({ type: 'num', val: num, line });
      continue;
    }
    // Identifiers / keywords
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      let id = '';
      while (
        i < code.length &&
        ((code[i] >= 'a' && code[i] <= 'z') ||
          (code[i] >= 'A' && code[i] <= 'Z') ||
          (code[i] >= '0' && code[i] <= '9') ||
          code[i] === '_')
      ) {
        id += code[i++];
      }
      tokens.push({ type: KEYWORDS.has(id) ? 'kw' : 'id', val: id, line });
      continue;
    }
    // Two-char operators
    const two = code.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '&&', '||', '+=', '-='].includes(two)) {
      tokens.push({ type: 'op', val: two, line });
      i += 2;
      continue;
    }
    // Single chars
    if ('+-*/%<>=!'.includes(ch)) {
      tokens.push({ type: 'op', val: ch, line });
      i++;
      continue;
    }
    if (ch === '(') { tokens.push({ type: 'lp', val: ch, line }); i++; continue; }
    if (ch === ')') { tokens.push({ type: 'rp', val: ch, line }); i++; continue; }
    if (ch === '{') { tokens.push({ type: 'lb', val: ch, line }); i++; continue; }
    if (ch === '}') { tokens.push({ type: 'rb', val: ch, line }); i++; continue; }
    if (ch === ',') { tokens.push({ type: 'comma', val: ch, line }); i++; continue; }
    if (ch === '.') { tokens.push({ type: 'dot', val: ch, line }); i++; continue; }
    if (ch === ';') { tokens.push({ type: 'semi', val: ch, line }); i++; continue; }
    i++;
  }

  tokens.push({ type: 'eof', val: '', line });
  return tokens;
}

type Expr =
  | { kind: 'lit'; val: number | string | boolean }
  | { kind: 'var'; name: string }
  | { kind: 'member'; obj: string; prop: string }
  | { kind: 'unary'; op: string; expr: Expr }
  | { kind: 'bin'; op: string; left: Expr; right: Expr }
  | { kind: 'call'; name: string; args: Expr[] };

type Stmt =
  | { kind: 'let'; name: string; expr: Expr }
  | { kind: 'assign'; name: string; op: string; expr: Expr }
  | { kind: 'if'; cond: Expr; thenBranch: Stmt[]; elseBranch: Stmt[] }
  | { kind: 'on'; event: string; body: Stmt[] }
  | { kind: 'expr'; expr: Expr };

export interface CompiledScript {
  handlers: Record<string, Stmt[]>;
  topLevel: Stmt[];
  error: string | null;
}

const scriptCache = new Map<string, CompiledScript>();

export function compileForgeScript(code: string): CompiledScript {
  const cached = scriptCache.get(code);
  if (cached) return cached;

  const tokens = tokenize(code);
  let pos = 0;

  const peek = () => tokens[pos] ?? tokens[tokens.length - 1];
  const next = () => tokens[pos++] ?? tokens[tokens.length - 1];
  const expect = (type: TokenType, val?: string): Token => {
    const t = next();
    if (t.type !== type || (val !== undefined && t.val !== val)) {
      throw new Error(`Line ${t.line}: Expected ${val ?? type}, got '${t.val}'`);
    }
    return t;
  };

  function parsePrimary(): Expr {
    const t = peek();
    if (t.type === 'num') { next(); return { kind: 'lit', val: parseFloat(t.val) }; }
    if (t.type === 'str') { next(); return { kind: 'lit', val: t.val }; }
    if (t.type === 'kw' && t.val === 'true') { next(); return { kind: 'lit', val: true }; }
    if (t.type === 'kw' && t.val === 'false') { next(); return { kind: 'lit', val: false }; }
    if (t.type === 'lp') {
      next();
      const expr = parseLogicalOr();
      expect('rp');
      return expr;
    }
    if (t.type === 'id') {
      next();
      if (peek().type === 'lp') {
        next();
        const args: Expr[] = [];
        while (peek().type !== 'rp' && peek().type !== 'eof') {
          args.push(parseLogicalOr());
          if (peek().type === 'comma') next();
        }
        expect('rp');
        return { kind: 'call', name: t.val, args };
      }
      if (peek().type === 'dot') {
        next();
        const prop = expect('id').val;
        return { kind: 'member', obj: t.val, prop };
      }
      return { kind: 'var', name: t.val };
    }
    throw new Error(`Line ${t.line}: Unexpected token '${t.val}'`);
  }

  function parseUnary(): Expr {
    if (peek().type === 'op' && (peek().val === '-' || peek().val === '!')) {
      const op = next().val;
      return { kind: 'unary', op, expr: parseUnary() };
    }
    return parsePrimary();
  }

  function parseMul(): Expr {
    let left = parseUnary();
    while (peek().type === 'op' && ['*', '/', '%'].includes(peek().val)) {
      const op = next().val;
      left = { kind: 'bin', op, left, right: parseUnary() };
    }
    return left;
  }

  function parseAdd(): Expr {
    let left = parseMul();
    while (peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
      const op = next().val;
      left = { kind: 'bin', op, left, right: parseMul() };
    }
    return left;
  }

  function parseCmp(): Expr {
    let left = parseAdd();
    while (peek().type === 'op' && ['<', '<=', '>', '>=', '==', '!='].includes(peek().val)) {
      const op = next().val;
      left = { kind: 'bin', op, left, right: parseAdd() };
    }
    return left;
  }

  function parseLogicalAnd(): Expr {
    let left = parseCmp();
    while (peek().type === 'op' && peek().val === '&&') {
      const op = next().val;
      left = { kind: 'bin', op, left, right: parseCmp() };
    }
    return left;
  }

  function parseLogicalOr(): Expr {
    let left = parseLogicalAnd();
    while (peek().type === 'op' && peek().val === '||') {
      const op = next().val;
      left = { kind: 'bin', op, left, right: parseLogicalAnd() };
    }
    return left;
  }

  function parseBlock(): Stmt[] {
    expect('lb');
    const stmts: Stmt[] = [];
    while (peek().type !== 'rb' && peek().type !== 'eof') {
      stmts.push(parseStmt());
      if (peek().type === 'semi') next();
    }
    expect('rb');
    return stmts;
  }

  function parseStmt(): Stmt {
    const t = peek();
    if (t.type === 'kw' && t.val === 'let') {
      next();
      const name = expect('id').val;
      expect('op', '=');
      return { kind: 'let', name, expr: parseLogicalOr() };
    }
    if (t.type === 'kw' && t.val === 'if') {
      next();
      const hasParen = peek().type === 'lp';
      if (hasParen) next();
      const cond = parseLogicalOr();
      if (hasParen) expect('rp');
      const thenBranch = parseBlock();
      let elseBranch: Stmt[] = [];
      if (peek().type === 'kw' && peek().val === 'else') {
        next();
        elseBranch = parseBlock();
      }
      return { kind: 'if', cond, thenBranch, elseBranch };
    }
    if (t.type === 'kw' && t.val === 'on') {
      next();
      const ev = next();
      if (ev.type !== 'id' && ev.type !== 'str') {
        throw new Error(`Line ${ev.line}: Expected event name after 'on'`);
      }
      // Optional unused parameter list like `on tick(dt)`
      if (peek().type === 'lp') {
        while (peek().type !== 'rp' && peek().type !== 'eof') next();
        expect('rp');
      }
      return { kind: 'on', event: ev.val.toLowerCase(), body: parseBlock() };
    }
    if (t.type === 'id' && tokens[pos + 1]?.type === 'op' && ['=', '+=', '-='].includes(tokens[pos + 1].val)) {
      const name = next().val;
      const op = next().val;
      return { kind: 'assign', name, op, expr: parseLogicalOr() };
    }
    return { kind: 'expr', expr: parseLogicalOr() };
  }

  try {
    const handlers: Record<string, Stmt[]> = {};
    const topLevel: Stmt[] = [];
    while (peek().type !== 'eof') {
      const stmt = parseStmt();
      if (stmt.kind === 'on') {
        handlers[stmt.event] = [...(handlers[stmt.event] ?? []), ...stmt.body];
      } else {
        topLevel.push(stmt);
      }
      if (peek().type === 'semi') next();
    }
    const compiled: CompiledScript = { handlers, topLevel, error: null };
    if (scriptCache.size > 120) scriptCache.clear();
    scriptCache.set(code, compiled);
    return compiled;
  } catch (err) {
    return {
      handlers: {},
      topLevel: [],
      error: err instanceof Error ? err.message : 'Syntax error',
    };
  }
}

type RuntimeVal = number | string | boolean;

function toNum(v: RuntimeVal): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function runForgeScript(code: string, ctx: ScriptContext, maxSteps = 500): ScriptRunResult {
  const compiled = compileForgeScript(code);
  if (compiled.error) {
    return { commands: [], logs: [], error: compiled.error, stepsUsed: 0 };
  }

  const commands: ScriptCommand[] = [];
  const logs: string[] = [];
  const env: Record<string, RuntimeVal> = {
    time: ctx.time,
    dt: ctx.dt,
    speed: ctx.speed,
    hp: ctx.hp,
    active: ctx.active,
    progress: ctx.progress,
    px: ctx.pos[0],
    py: ctx.pos[1],
    pz: ctx.pos[2],
  };

  let steps = 0;

  function tickStep() {
    steps++;
    if (steps > maxSteps) {
      throw new Error(`Execution step limit (${maxSteps}) exceeded`);
    }
  }

  function evalExpr(expr: Expr): RuntimeVal {
    tickStep();
    switch (expr.kind) {
      case 'lit':
        return expr.val;
      case 'var':
        if (expr.name in env) return env[expr.name];
        if (expr.name in ctx.state) return ctx.state[expr.name];
        return 0;
      case 'member':
        if (expr.obj === 'pos') return expr.prop === 'x' ? ctx.pos[0] : expr.prop === 'y' ? ctx.pos[1] : ctx.pos[2];
        if (expr.obj === 'rot') return expr.prop === 'x' ? ctx.rot[0] : expr.prop === 'y' ? ctx.rot[1] : ctx.rot[2];
        if (expr.obj === 'vel') return expr.prop === 'x' ? ctx.vel[0] : expr.prop === 'y' ? ctx.vel[1] : ctx.vel[2];
        if (expr.obj === 'state') return ctx.state[expr.prop] ?? 0;
        return 0;
      case 'unary': {
        const v = evalExpr(expr.expr);
        return expr.op === '-' ? -toNum(v) : !v;
      }
      case 'bin': {
        const l = evalExpr(expr.left);
        if (expr.op === '&&') return l ? evalExpr(expr.right) : false;
        if (expr.op === '||') return l ? true : evalExpr(expr.right);
        const r = evalExpr(expr.right);
        switch (expr.op) {
          case '+':
            return typeof l === 'string' || typeof r === 'string' ? `${l}${r}` : toNum(l) + toNum(r);
          case '-': return toNum(l) - toNum(r);
          case '*': return toNum(l) * toNum(r);
          case '/': {
            const denom = toNum(r);
            return denom === 0 ? 0 : toNum(l) / denom;
          }
          case '%': {
            const denom = toNum(r);
            return denom === 0 ? 0 : toNum(l) % denom;
          }
          case '<': return toNum(l) < toNum(r);
          case '<=': return toNum(l) <= toNum(r);
          case '>': return toNum(l) > toNum(r);
          case '>=': return toNum(l) >= toNum(r);
          case '==': return l === r;
          case '!=': return l !== r;
          default: return 0;
        }
      }
      case 'call': {
        const args = expr.args.map(evalExpr);
        switch (expr.name) {
          case 'sin': return Math.sin(toNum(args[0]));
          case 'cos': return Math.cos(toNum(args[0]));
          case 'abs': return Math.abs(toNum(args[0]));
          case 'sqrt': return Math.sqrt(Math.max(0, toNum(args[0])));
          case 'floor': return Math.floor(toNum(args[0]));
          case 'min': return Math.min(toNum(args[0]), toNum(args[1]));
          case 'max': return Math.max(toNum(args[0]), toNum(args[1]));
          case 'clamp': return Math.max(toNum(args[1]), Math.min(toNum(args[2]), toNum(args[0])));
          case 'rand': return Math.random() * (args.length ? toNum(args[0]) : 1);
          case 'move':
            commands.push({ kind: 'move', dx: toNum(args[0]), dy: toNum(args[1]), dz: toNum(args[2]) });
            return 0;
          case 'rotate':
            commands.push({ kind: 'rotate', rx: toNum(args[0]), ry: toNum(args[1]), rz: toNum(args[2]) });
            return 0;
          case 'setPos':
            commands.push({ kind: 'setPos', x: toNum(args[0]), y: toNum(args[1]), z: toNum(args[2]) });
            return 0;
          case 'setScale':
            commands.push({ kind: 'setScale', s: Math.max(0.2, Math.min(5, toNum(args[0]))) });
            return 0;
          case 'impulse':
            commands.push({ kind: 'impulse', vx: toNum(args[0]), vy: toNum(args[1]), vz: toNum(args[2]) });
            return 0;
          case 'setPartRot':
            commands.push({
              kind: 'setPartRot',
              role: String(args[0] ?? 'static'),
              rx: toNum(args[1]),
              ry: toNum(args[2]),
              rz: toNum(args[3]),
            });
            return 0;
          case 'getState':
            return ctx.state[String(args[0] ?? '')] ?? 0;
          case 'setState': {
            const key = String(args[0] ?? '');
            const val = args[1] ?? 0;
            commands.push({ kind: 'setState', key, val });
            ctx.state[key] = val;
            return val;
          }
          case 'spawnSpark':
            commands.push({ kind: 'spawnSpark', count: Math.min(24, Math.max(1, Math.round(toNum(args[0] ?? 6)))) });
            return 0;
          case 'playTone':
            commands.push({ kind: 'playTone', freq: Math.max(60, Math.min(2000, toNum(args[0] ?? 440))), dur: Math.min(1.5, toNum(args[1] ?? 0.15)) });
            return 0;
          case 'setStatus':
            commands.push({ kind: 'setStatus', label: String(args[0] ?? '') });
            return 0;
          case 'log': {
            const msg = args.map(String).join(' ');
            logs.push(msg);
            commands.push({ kind: 'log', message: msg });
            return msg;
          }
          case 'broadcast':
            commands.push({ kind: 'broadcast', event: String(args[0] ?? 'ping'), val: args[1] ?? 1 });
            return 0;
          default:
            return 0;
        }
      }
    }
  }

  function execBlock(stmts: Stmt[]) {
    for (let i = 0; i < stmts.length; i++) {
      tickStep();
      const s = stmts[i];
      if (s.kind === 'let') {
        env[s.name] = evalExpr(s.expr);
      } else if (s.kind === 'assign') {
        const val = evalExpr(s.expr);
        if (s.op === '=') env[s.name] = val;
        else if (s.op === '+=') env[s.name] = toNum(env[s.name] ?? 0) + toNum(val);
        else if (s.op === '-=') env[s.name] = toNum(env[s.name] ?? 0) - toNum(val);
      } else if (s.kind === 'if') {
        if (evalExpr(s.cond)) execBlock(s.thenBranch);
        else if (s.elseBranch.length) execBlock(s.elseBranch);
      } else if (s.kind === 'expr') {
        evalExpr(s.expr);
      }
    }
  }

  try {
    const ev = ctx.event.toLowerCase();
    if (compiled.topLevel.length > 0 && (ev === 'run' || ev === 'spawn' || ev === 'interact')) {
      execBlock(compiled.topLevel);
    }
    const handler = compiled.handlers[ev];
    if (handler) {
      execBlock(handler);
    }
    return { commands, logs, error: null, stepsUsed: steps };
  } catch (err) {
    return {
      commands,
      logs,
      error: err instanceof Error ? err.message : 'Runtime error',
      stepsUsed: steps,
    };
  }
}

export const FORGESCRIPT_EXAMPLES: Array<{ label: string; code: string }> = [
  {
    label: 'Orbit Hover',
    code: `on tick(dt) {
  let y = sin(time * 2.2) * 0.04
  move(0, y, 0)
  rotate(0, dt * 1.1, 0)
}`,
  },
  {
    label: 'Bounce Pad',
    code: `on collide {
  impulse(0, 14, 0)
  spawnSpark(10)
  playTone(520, 0.18)
  log("Launch triggered")
}`,
  },
  {
    label: 'Turret Sweep',
    code: `on tick(dt) {
  if active {
    let sweep = sin(time * 1.4) * 0.65
    setPartRot("turret_yaw", 0, sweep, 0)
    setStatus("Scanning sector")
  }
}`,
  },
  {
    label: 'Pulse Alert',
    code: `on interact {
  spawnSpark(14)
  playTone(320, 0.25)
  broadcast("alert", 1)
  log("Alert sent to room")
}`,
  },
];
