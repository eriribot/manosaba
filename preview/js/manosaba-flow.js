import {commitDossierEvent, legacyAffinity, observeBook, readDossier, registerQuestioningRoster, storyPlaythrough} from './manosaba-prison-model.js';
import {bondForChoice, bondForCommand, clockAtEntry, profileFacts} from './manosaba-bond-choices.js';
import {caseLineReached, hiroDeathLine, isCaseFinding} from './manosaba-case-records.js';
import {atLoungeQuestioning, meetingScene, meetingAfter, meetingPath, questioningScene, questioningAfter, questioningPath, questioningFollowup} from './manosaba-player-opening.js';

// Naninovel command playlists use zero-based source lines and indentation for nested blocks.
const defaults = {
  g_pi:3.1416, g_fadeDurationAtScenarioTransition:1.5, g_backgroundDefaultScale:1.125,
  g_gameProgress:0, g_moviePlayed:0, g_playedCorrectChoice:0, hasWitchBook:false, isReenact:false,
  allowToggleUI:false, quickSaveSlotId:1, commonBadEndId:'01', chosenAreaFlag:0, courtStandCount:13
};

const precedence = { '||':1, '&&':2, '=':3, '==':3, '!=':3, '<':4, '>':4, '<=':4, '>=':4,
  '+':5, '-':5, '*':6, '/':6, '%':6 };
const math = { max:Math.max, min:Math.min, sin:Math.sin, cos:Math.cos, abs:Math.abs };
function binary(op, a, b) {
  switch (op) {
    case '||': return Boolean(a || b);
    case '&&': return Boolean(a && b);
    case '=': case '==': return a === b || String(a) === String(b);
    case '!=': return !binary('==', a, b);
    case '<': return a < b;
    case '>': return a > b;
    case '<=': return a <= b;
    case '>=': return a >= b;
    case '+': return a + b;
    case '-': return Number(a) - Number(b);
    case '*': return Number(a) * Number(b);
    case '/': return Number(a) / Number(b);
    case '%': return Number(a) % Number(b);
  }
}

// Interpret the compiled project's expression grammar. Unset Naninovel flags default to zero.
export function evaluateFlowExpression(source, vars = {}) {
  const text = String(source).trim();
  const tokens = [];
  const lexer = /\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\d+(?:\.\d+)?|[A-Za-z_]\w*|==|!=|<=|>=|&&|\|\||[()?:,+*/%!<>=-])/gy;
  while (lexer.lastIndex < text.length) {
    const position = lexer.lastIndex, match = lexer.exec(text);
    if (!match) throw new Error('Unsupported expression at ' + text.slice(position));
    tokens.push(match[0].trim());
  }
  let pos = 0;
  function expect(token) {
    if (tokens[pos++] !== token) throw new Error('Expected ' + token + ' in ' + text);
  }
  function primary() {
    const token = tokens[pos++];
    if (!token) throw new Error('Missing expression in ' + text);
    if (token === '!') return !primary();
    if (token === '-') return -primary();
    if (token === '+') return +primary();
    if (token === '(') { const result = expression(); expect(')'); return result; }
    if (token[0] === '"' || token[0] === "'") return token.slice(1,-1).replace(/\\(["'\\])/g,'$1');
    if (/^\d/.test(token)) return Number(token);
    if (!/^[A-Za-z_]\w*$/.test(token)) throw new Error('Unexpected token ' + token + ' in ' + text);
    if (tokens[pos] === '(') {
      const fn = Object.hasOwn(math, token.toLowerCase()) && math[token.toLowerCase()];
      if (!fn) throw new Error('Unknown expression function ' + token);
      pos++;
      const args = [];
      if (tokens[pos] !== ')') {
        args.push(expression());
        while (tokens[pos] === ',') { pos++; args.push(expression()); }
      }
      expect(')');
      return fn(...args);
    }
    if (/^(true|false)$/i.test(token)) return token.toLowerCase() === 'true';
    return Object.hasOwn(vars, token) ? vars[token] : 0;
  }
  function expression(min = 0) {
    let result = primary();
    while (Object.hasOwn(precedence, tokens[pos]) && precedence[tokens[pos]] >= min) {
      const op = tokens[pos++];
      result = binary(op, result, expression(precedence[op] + 1));
    }
    if (!min && tokens[pos] === '?') {
      pos++;
      const yes = expression(); expect(':');
      const no = expression();
      result = result ? yes : no;
    }
    return result;
  }
  const result = expression();
  if (pos !== tokens.length) throw new Error('Unconsumed expression in ' + text);
  return result;
}

function parameterText(param, vars) {
  const parts = param?.raw?.parts;
  return parts?.length ? parts.map(p => p.expression ? evaluateFlowExpression(p.expression, vars) : p.text || p.id).join('') : param?.value;
}
function assign(source, vars, skip) {
  const m = /^\s*([A-Za-z_]\w*)\s*(\+\+|--|=)\s*([\s\S]*)$/.exec(source);
  if (!m) throw new Error('Unsupported assignment ' + source);
  const [,name,op,rhs] = m;
  if (skip(name)) return;
  const value = op === '=' ? evaluateFlowExpression(rhs, vars) : Number(vars[name] || 0) + (op === '++' ? 1 : -1);
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Non-finite variable ' + name);
  vars[name] = value;
  return name;
}
function blockEnd(commands, index) {
  const indent = commands[index].indent;
  let end = index + 1;
  while (end < commands.length && commands[end].indent > indent) end++;
  return end;
}
function commandAtLabel(track, name) {
  if (!name) return 0;
  const label = track.labels.find(item => item.name === name);
  if (!label) throw new Error('Unknown label ' + track.path + '.' + name);
  const index = track.commands.findIndex(c => c.line >= label.line);
  return index < 0 ? track.commands.length : index;
}
const clone = value => JSON.parse(JSON.stringify(value));

export class ManosabaFlow {
  constructor({loadTrack, language = () => 'zh', variables = {}, onSoftReset}) {
    this.loadTrack = loadTrack;
    this.language = language;
    this.initial = variables;
    this.onSoftReset = onSoftReset;
    this.vars = Object.create(null);
    this.tracks = new Map();
  }
  async trackFor(path) {
    const track = this.tracks.get(path) || await this.loadTrack(path);
    if (!track || track.path !== path || !Array.isArray(track.commands)) throw new Error('Invalid track ' + path);
    this.tracks.delete(path);
    this.tracks.set(path, track);
    if (this.tracks.size > 8) this.tracks.delete(this.tracks.keys().next().value);
    return track;
  }
  evaluate(expression) { return evaluateFlowExpression(expression, this.vars); }
  resolve(param) {
    const parts = param?.raw?.parts || [];
    if (!parts.some(part => part.expression)) return param?.value;
    if (parts.length === 1) return this.evaluate(parts[0].expression);
    return parameterText(param, this.vars);
  }
  async start(path, {direct = false, variables = {}} = {}) {
    this.preparedBookPath = null;
    this.vars = Object.assign(Object.create(null), defaults, this.initial, variables, {isDebugDirectJump:direct});
    this.dossier = readDossier(null,this.vars);
    this.stack = [];
    this.correctChoices = [];
    this.badEnds = [];
    this.skipEnabled = false;
    await this.jump(path);
    if(direct)Object.assign(this.dossier.globals,clockAtEntry(this.path));
  }
  async jump(path, label = '') {
    const track = await this.trackFor(path || this.path);
    const index = commandAtLabel(track, label);
    this.path = track.path;
    this.dossier.globals.playthrough = storyPlaythrough(this.path) ?? this.dossier.globals.playthrough;
    this.track = track;
    this.index = index;
    this.options = [];
    this.pending = null;
    this.ending = null;
  }
  async gotoLabel(label) { await this.jump(this.path, label); }
  async callLabel(label) { await this.call(this.path, label); }
  async witchBookReset(command, path) {
    const p = command.params;
    // A directory jump with a recorded main-route inventory already has its scene-specific state.
    if (this.preparedBookPath === path) {
      this.preparedBookPath = null;
      if (p.IsDebugDirectJump) return null;
    }
    // v1.1.2 skips only a supplied flag that evaluates to false. An omitted flag always runs.
    if (p.IsDebugDirectJump && !this.resolve(p.IsDebugDirectJump)) return null;
    const match = /Act(\d+)_Chapter(\d+)_(Adv|Trial|Bad)/.exec(path.split('/').pop());
    if (!match) throw new Error('Cannot identify WitchBook reset chapter');
    const target = await this.trackFor(p.Path.value.name.value);
    const prefix = 'Reset' + Number(match[1]) + '-' + Number(match[2]) + '-' + (match[3] === 'Trial' ? 'Trial' : 'Adv');
    const variant = prefix + (p.Version?.value || 1);
    return [target.path, target.labels.some(l => l.name === variant) ? variant : prefix];
  }
  async call(path, label) {
    const frame = {path:this.path, index:this.index, options:this.options};
    await this.jump(path, label);
    this.stack.push(frame);
  }
  async back() {
    const frame = this.stack.at(-1);
    if (!frame) throw new Error('Unexpected Return at ' + this.path);
    const track = await this.trackFor(frame.path);
    this.stack.pop();
    this.path = frame.path; this.track = track; this.index = frame.index;
    this.dossier.globals.playthrough = storyPlaythrough(this.path) ?? this.dossier.globals.playthrough;
    this.options = frame.options; this.pending = null;
    return frame;
  }
  destination(param) {
    const value = param?.value;
    if (!param?.raw?.parts?.some(p => p.expression) && value?.name) {
      return [value.name.value || this.path, value.value.value || ''];
    }
    const raw = String(parameterText(param, this.vars));
    const point = raw.indexOf('.');
    return point < 0 ? [raw,''] : [raw.slice(0,point) || this.path,raw.slice(point+1)];
  }
  event(kind, command, extra = {}) { return {kind,path:this.path,track:this.track,command,...extra}; }
  pendingEvent() {
    const c = this.track.commands[this.pending.index];
    if (this.pending.kind !== 'choice') {
      return this.event('interaction', c, this.pending.warning ? {warning:this.pending.warning} : {});
    }
    return this.event('choice', c, {options:this.options.map(({id,index}) => {
      const command = this.track.commands[index], p = command.params.ChoiceSummary;
      return {id, textId:p.value?.parts?.[0]?.id || '', text:parameterText(p,this.vars),
        locked:Boolean(command.params.Lock?.value), command};
    })});
  }
  choose(id) {
    if (this.pending?.kind !== 'choice') throw new Error('No pending choices');
    const entry = this.options.find(row => row.id === id);
    if (!entry || this.track.commands[entry.index].params.Lock?.value) throw new Error('Invalid choice ' + id);
    const params = this.track.commands[entry.index].params;
    const optionId = params.ChoiceSummary?.value?.parts?.[0]?.id;
    const caller = this.stack.at(-1);
    if (optionId === 'Common_Return' && params.ButtonPath?.value === 'ChoiceButtons/Trial/Cancel' && caller?.path === this.path) {
      // The testimony link interrupted a displayed command. Its continuation is already past that line.
      caller.returnToTestimony = true;
    }
    const effect = optionId && bondForChoice(this.path,optionId);
    if (effect) this.applyBondEvent('choice/'+this.path+'/'+optionId,[].concat(effect));
    // Every choice in this build ends its nested block with goto, return or title.
    this.index = entry.index + 1;
    this.options = []; this.pending = null;
  }
  answer(value) {
    if (this.pending?.kind !== 'interaction') throw new Error('No pending interaction');
    const c = this.track.commands[this.pending.index];
    if (c.type === 'ChoiceMapArea') {
      const allowed = c.params.MapAreaNames.value.map(x => x.value);
      if (!allowed.includes(value)) throw new Error('Unknown map area ' + value);
      this.vars.chosenAreaId = value;
    } else if (c.type === 'ChoiceEvidence') {
      if (typeof value !== 'string' || !value.length) throw new Error('No evidence selected');
      this.vars.chosenEvidenceId = value;
    }
    this.pending = null;
  }
  snapshot() {
    return clone({version:1,path:this.path,index:this.index,stack:this.stack,options:this.options,
      pending:this.pending,ending:this.ending,vars:this.vars,skipEnabled:this.skipEnabled,
      correctChoices:this.correctChoices,badEnds:this.badEnds,dossier:this.dossier});
  }
  hasEvent(key) { return this.dossier.applied_events.includes(key); }
  applyBondEvent(key,events) {
    const result = commitDossierEvent(this.dossier,key,events);
    if (result.applied) {
      for (const [id,p] of Object.entries(this.dossier.prisoners)) {
        if (p.affection_known) this.vars['affinity_'+id] = p.affection;
      }
    }
    return result;
  }
  syncPrisonBook(profiles,{complete=false}={}) {
    const frame = this.path?.startsWith('Act') ? this : this.stack?.findLast(f=>f.path.startsWith('Act'));
    const track = frame===this ? this.track : this.tracks.get(frame?.path);
    const path = frame?.path ?? (this.path===questioningPath ? questioningFollowup : undefined);
    const context = {path,commands:track?.commands,cursor:frame?.index};
    if (atLoungeQuestioning(this)) profiles = registerQuestioningRoster(this.dossier,profiles);
    // On the original route, only the confirmed casualty precedes the native handbook update.
    if (!profiles?.Hiro && (path===questioningScene || path===questioningFollowup) && caseLineReached(hiroDeathLine,context)) {
      profiles = {...profiles,Hiro:1};
    }
    return observeBook(this.dossier,profiles,profileFacts,context,complete);
  }
  recordCorrectChoice(number) {
    if (!Number.isInteger(number) || number < 1 || number > 32) return;
    if (!this.correctChoices.includes(number)) this.correctChoices.push(number);
    // The native command passes Number - 1 to SetAndSaveFlagAsync, using its OR operation.
    this.vars.g_playedCorrectChoice = (this.vars.g_playedCorrectChoice | 0) | (1 << (number - 1));
  }
  async restore(saved) {
    if (saved?.version !== 1 || !Array.isArray(saved.stack) || !Array.isArray(saved.options)) throw new Error('Invalid flow save');
    const s = clone(saved);
    for (const frame of [s, ...s.stack]) {
      const track = await this.trackFor(frame.path);
      if (!Number.isInteger(frame.index) || frame.index < 0 || frame.index > track.commands.length) throw new Error('Invalid cursor ' + frame.path);
      if (frame.options.some(o => track.commands[o.index]?.type !== 'AddChoice')) throw new Error('Invalid saved choices');
    }
    const track = await this.trackFor(s.path);
    if (s.pending && !track.commands[s.pending.index]) throw new Error('Invalid saved interaction');
    this.path=s.path; this.track=track; this.index=s.index; this.stack=s.stack; this.options=s.options;
    this.pending=s.pending; this.ending=s.ending; this.skipEnabled=s.skipEnabled;
    this.vars=Object.assign(Object.create(null),s.vars); this.badEnds=s.badEnds;
    this.dossier=readDossier(s.dossier,this.vars,s);
    this.correctChoices=[];
    for (const number of s.correctChoices || []) this.recordCorrectChoice(number);
  }
  async next() {
    if (!this.track) throw new Error('Start the flow before reading it');
    for (let steps = 0; steps < 10000; steps++) {
      if (this.pending) return this.pendingEvent();
      // A gosub at the boundary preserves every original command index, including old saves.
      if (this.path === meetingScene && this.vars.playerRoute && !this.vars.playerMetEma &&
          this.track.commands[this.index-1]?.params.Text?.value?.parts?.[0]?.id === meetingAfter) {
        await this.call(meetingPath);
      }
      if (this.path === questioningScene && this.vars.playerRoute && !this.vars.playerQuestionedInLounge &&
          this.track.commands[this.index-1]?.params.Text?.value?.parts?.[0]?.id === questioningAfter) {
        await this.call(questioningPath);
      }
      if (this.ending || this.index === this.track.commands.length) return this.event('end',null,{reason:this.ending || 'eof'});
      const {commands} = this.track, i = this.index++, c = commands[i], p = c.params;
      const val = key => p[key]?.value;
      try {
        if (c.type==='PrintTextModified' && isCaseFinding(p.Text?.value?.parts?.[0]?.id)) {
          const known = Object.fromEntries(Object.entries(this.dossier.prisoners).map(([id,record])=>[id,record.profile_version]));
          this.syncPrisonBook(known);
        }
        const effect = bondForCommand(this.path,c);
        if (effect) {
          const textId = c.params.Text?.value?.parts?.[0]?.id;
          this.applyBondEvent('story/'+this.path+'/'+(textId || c.rid || i),[].concat(effect));
        }
        switch (c.type) {
          case 'BeginIf': case 'BeginIfCurrentLanguage': {
            let pass;
            if (c.type === 'BeginIf') pass = evaluateFlowExpression(parameterText(p.Expression,this.vars),this.vars);
            else {
              const language = typeof this.language === 'function' ? this.language() : this.language;
              pass = String(language).toLowerCase().split('-')[0] === String(val('LanguageName')).toLowerCase().split('-')[0];
              if (val('Unless')) pass = !pass;
            }
            if (!pass) {
              this.index = blockEnd(commands,i);
              if (commands[this.index]?.type === 'Else' && commands[this.index].indent === c.indent) this.index++;
            }
            break;
          }
          case 'Else': this.index = blockEnd(commands,i); break;
          case 'SetCustomVariable': {
            const key = 'affinity/'+this.path+'/'+(c.rid ?? i);
            const name = assign(parameterText(p.Expression,this.vars),this.vars,
              field=>field.startsWith('affinity_') && (this.hasEvent(key) || this.dossier.prisoners[field.slice(9)]?.alive===false));
            if (name?.startsWith('affinity_') && legacyAffinity(this.dossier,name.slice(9),this.vars[name])) {
              this.vars[name] = this.dossier.prisoners[name.slice(9)].affection;
              this.dossier.applied_events.push(key);
            }
            break;
          }
          case 'SetCustomVariableAsFlag': {
            const name = val('VariableName'); this.vars[name] = (Number(this.vars[name]) || 0) | (1 << val('Number')); break;
          }
          case 'GotoModified': {
            const [path,label] = this.destination(p.Path);
            const resetScene = path !== this.path && val('SoftReset');
            await this.jump(path,label);
            if (resetScene) this.onSoftReset?.();
            break;
          }
          case 'Gosub': await this.call(...this.destination(p.Path)); break;
          case 'GosubResetWitchBook': {
            const target = await this.witchBookReset(c,c.sourceScene || this.path);
            if (target) await this.call(...target);
            break;
          }
          case 'Return': {
            const caller = await this.back();
            if (caller.returnToTestimony) {
              const testimony = this.track.commands[caller.index-1];
              if (testimony?.type === 'PrintDebateText') return this.event('command',testimony,{redrawTestimony:true});
            }
            break;
          }
          case 'CancelGosub': this.stack.pop(); break;
          case 'AddChoice':
            this.options.push({id:this.path + ':' + c.rid,index:i});
            this.index = blockEnd(commands,i); break;
          case 'ClearChoiceHandler': {
            const handler = val('HandlerId');
            this.options = this.options.filter(o => handler !== '*' && (commands[o.index].params.HandlerId?.value || '') !== (handler || ''));
            break;
          }
          case 'StopForChoice':
            // The compiled command's clear branch empties its list and returns before Stop.Execute.
            if (val('Clear')) { this.options = []; break; }
            if (!this.options.length) {
              this.pending = {kind:'interaction',index:i,warning:'StopForChoice has no displayed choices'};
              return this.pendingEvent();
            }
            this.pending = {kind:'choice',index:i};
            return this.pendingEvent();
          case 'Stop': case 'ChoiceMapArea': case 'ChoiceEvidence':
            this.pending = {kind:c.type === 'Stop' && this.options.length ? 'choice' : 'interaction',index:i};
            return this.pendingEvent();
          case 'SetBadId': this.vars.commonBadEndId = String(val('CommonBadEndId')).padStart(2,'0'); return this.event('command',c);
          case 'Skip': this.skipEnabled = Boolean(val('Enable')); return this.event('command',c);
          case 'RecordCorrectChoice':
            this.recordCorrectChoice(val('Number'));
            return this.event('command',c);
          case 'ProcessBadEnd': {
            const event = this.event('command',c);
            this.badEnds.push({path:this.path,number:val('Number'),kind:val('BadEndPartKind')});
            await this.jump('System/System_BadEnd');
            return event;
          }
          case 'ReturnToTitle': case 'Quit':
            this.ending = c.type === 'Quit' ? 'quit' : 'title';
            return this.event('end',c,{reason:this.ending});
          default: return this.event('command',c);
        }
      } catch (err) {
        throw new Error(this.path + ':' + c.line + ' ' + c.type + ' · ' + err.message,{cause:err});
      }
    }
    throw new Error('Control-flow loop without a presentation event at ' + this.path + ':' + this.index);
  }
}
