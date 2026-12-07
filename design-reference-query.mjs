import { loadCatalog, CATALOG_PATH } from "./extensions/lookup-case-action-query.mjs";
import { PUBLIC_SITE_URL, SITE_ROOT, publicSiteFiles, siteAssetExists } from "./app-paths.mjs";
const READ_FAILED = "The reference search failed.";
const DIMENSION_ASK = /剖面|槽口|榫槽|断面|宽度|缝宽|多宽|多厚|多紧|多长|尺寸|夹紧力|夹紧|力度|压力|扭矩|section|profile|slot width|groove width|gap width|dimension|force|pressure|torque|tightness/i;
const DIMENSION_RECORD = /\d+(?:\.\d+)?\s*(?:mm|cm|kn|nm|mpa|millimetres?|millimeters?|newtons?)|\b(?:section|profile|slot width|groove width|gap width|clamping force|clamp pressure|torque)\b/i;
const STOP = new Set(["a", "an", "the", "of", "to", "and", "or", "with", "in", "on", "for", "by", "at", "from", "into", "after", "before", "away", "back", "near", "then", "next", "later", "once", "during", "while", "onto", "upon", "over", "under", "again", "first"]);
const GENERIC = new Set(["timber", "wood", "member", "piece", "board", "plate", "component", "part", "material", "joint", "connection", "assembly", "tool", "work", "hand", "person"]);
const LOCATOR = new Set(["end", "gap"]);
const MODIFIER = new Set(["flat", "loose", "tight", "straight", "round", "square", "upper", "lower", "left", "right", "inner", "outer", "small", "large", "long", "short", "same", "other"]);

// The catalog labels are English. Normalize inflections and common translations
// before comparing the requested operation with the operation in the record.
const ACTION_TERMS = new Map([
  ["reposition", ["reposition", "relocate", "move", "shift", "change"]],
  ["position", ["position", "place", "placement", "set", "locate"]],
  ["apply", ["apply", "spread", "coat", "dispense", "glue"]],
  ["insert", ["insert", "insertion", "seat", "fit"]],
  ["guide", ["guide", "feed", "lead", "thread"]],
  ["attempt", ["attempt", "try", "test"]],
  ["machine", ["machine", "machining", "mill", "cut"]],
  ["fasten", ["fasten", "fix", "attach", "secure", "anchor"]],
  ["hold", ["hold", "stabilize", "steady", "support"]],
  ["lift", ["lift", "raise", "elevate", "hoist"]],
  ["rotate", ["rotate", "turn", "flip", "tilt"]],
  ["retract", ["retract", "withdraw", "retreat"]],
  ["adjust", ["adjust", "align", "realign"]],
  ["release", ["release", "unclamp", "detach"]],
  ["nail", ["nail", "nailing"]],
  ["drill", ["drill", "drilling"]],
  ["operate", ["operate", "use"]],
].flatMap(([key, words]) => words.map((word) => [stem(word), key])));
const SUBJECT_TERMS = new Map([
  ["link", ["linked", "connected", "coupled"]],
  ["pair", ["pair", "two", "twin", "dual"]],
  ["scaffold", ["scaffold", "scaffolding"]],
  ["adhesive", ["adhesive", "glue"]],
  ["bottom", ["bottom", "base"]],
  ["timber", ["timber", "wood", "beam", "lath"]],
  ["panel", ["panel", "plate"]],
  ["jaw", ["jaw", "jaws"]],
  ["unit", ["unit", "module", "cassette"]],
].flatMap(([key, words]) => words.map((word) => [stem(word), key])));
const TITLE_FILLER = new Set(["action", "step", "case", "image", "reference", "way", "method", "process", "detail", "work", "area", "position", "another", "different"]);
const MEASUREMENT_TERM = /深度|多深|多大|多重|多快|匀速|转速|速度|净距|离.{0,12}多少|多少\s*(?:厘米|毫米|米|度)|角度|握力|受力|温度|胶种|胶的类型|哪种胶|环氧|聚氨酯|\b(?:depth|penetration|how deep|clearance|vertical distance|centimet(?:er|re)s?|millimet(?:er|re)s?|angle|torque|weight|speed|angular velocity|adhesive type|glue type|epoxy|polyurethane)\b/i;

let cached;

export function findDesignReferences(input = {}, options = {}) {
  const library = buildLibrary(options.catalogPath, options.siteRoot);
  const query = String(input.query || "");
  const role = input.role === "human" ? "human" : "any";
  const caseId = normalizeCase(input.caseId) || caseMentioned(query);
  const aspects = normalizeAspects(input);
  const dimensionAsked = DIMENSION_ASK.test(`${query} ${aspects.map((item) => item.label).join(" ")}`);
  const base = {
    query,
    aspects,
    role,
    caseId: caseId || null,
    dimensionAsked,
    dimensionFound: false,
    references: [],
    unmatched: [],
    library: library.summary,
  };
  if (!aspects.length) {
    return designGap(base, []);
  }
  const documents = eventDocuments(library);
  const weights = expressionWeights(documents, aspects);
  const scored = documents.map((doc) => scoreDocument(doc, aspects, weights)).filter((item) => item.score > 0);
  const inScope = scored.filter((item) => (!caseId || item.doc.caseId === caseId) && (role !== "human" || item.doc.installationGroup === "Human-led"));
  const gaps = [];
  for (const aspect of aspects) {
    const anywhere = scored.some((item) => item.aspects.has(aspect.label));
    const scoped = inScope.some((item) => item.aspects.has(aspect.label));
    if (!anywhere) gaps.push(`No record was found for “${aspect.label}”.`);
    else if (!scoped) gaps.push(`There are records for “${aspect.label}” outside the current search filters.`);
  }
  const specific = (item) => [...item.hits.values()].some((hit) => weights.get(hit.word) && !weights.get(hit.word).generic);
  activeFamilies = familiesFromQuestion(query, aspects);
  const conditions = aspects.map(searchCondition);
  const actionMatches = new Map(inScope.map((item) => [item, actionMatch(item.doc.event.actionName, conditions)]));
  const hasPrimaryMatch = [...actionMatches.values()].some((match) => match.actions > 0);
  const specificHits = inScope.filter((item) => specific(item) || actionMatches.get(item).actions > 0)
    .sort((a, b) => compareActionMatches(actionMatches.get(a), actionMatches.get(b)) || b.score - a.score);
  if (!specificHits.length) {
    return designGap(base, gaps);
  }
  const best = specificHits[0].score;
  const picked = (hasPrimaryMatch
    ? specificHits.filter((item) => actionMatches.get(item).actions > 0)
    : specificHits.filter((item) => titleExplainsReference(item, conditions) && item.score >= best * 0.35)
  ).slice(0, 40);
  const seenDocs = new Set(picked);
  for (const item of picked) {
    for (const other of inScope) {
      if (other.doc.interval === item.doc.interval && !seenDocs.has(other)) {
        seenDocs.add(other);
        picked.push(other);
      }
    }
  }
  const grouped = presentGroups(groupCandidates(picked), aspects, actionMatches);
  const references = grouped.shown;
  const omitted = grouped.omitted;
  const dimensionFound = references.some((item) => item.sourceFields.some((field) => DIMENSION_RECORD.test(field.text)));
  if (dimensionAsked && !dimensionFound) {
    gaps.push(references.length
      ? "These records identify the named parts and actions. The source gives no measurement for the requested gap, tightness, force, or dimension."
      : "No corresponding measurement was found.");
  }
  if (!references.length) {
    return { ...designGap(base, gaps), omitted };
  }
  const supportedByJudgment = new Set(references.flatMap((item) => (item.judgments || []).filter((judgment) => judgment.state === "supported").map((judgment) => judgment.label)));
  const displayUnmatched = aspects.filter((aspect) => !supportedByJudgment.has(aspect.label)).map((aspect) => aspect.label);
  const complete = displayUnmatched.length === 0 && !(dimensionAsked && !dimensionFound);
  const visibleGaps = gaps.filter((gap) => ![...supportedByJudgment].some((label) => gap.includes(`“${label}”`)));
  const conclusion = buildConclusion(query, aspects, references, displayUnmatched, dimensionAsked && !dimensionFound);
  return {
    ...base,
    status: complete ? "matched" : "partial",
    conclusion,
    references,
    omitted,
    unmatched: displayUnmatched,
    dimensionFound,
    gaps: visibleGaps,
  };
}

export { READ_FAILED };

export function designReferenceCoverage(options = {}) {
  const library = buildLibrary(options.catalogPath, options.siteRoot);
  return library.cases.map((item) => ({
    caseId: item.id,
    installationGroup: item.installationGroup,
    events: item.eventCount,
    boards: item.boardCount,
    drawings: item.drawingCount,
    actionPairs: item.pairCount,
    openable: item.openable,
  }));
}

function normalizeAspects(input) {
  const aspects = [];
  const source = Array.isArray(input.aspects) ? input.aspects : [];
  for (const item of source) {
    if (typeof item === "string") pushAspect(aspects, item, [item]);
    else if (item && typeof item === "object") {
      const raw = [].concat(item.words || [], item.terms || []);
      pushAspect(aspects, item.label || raw[0] || "", raw);
    }
  }
  if (!aspects.length && Array.isArray(input.terms)) {
    for (const term of input.terms) pushAspect(aspects, term, [term]);
  }
  if (!aspects.length) {
    for (const word of String(input.query || "").match(/[A-Za-z][A-Za-z/-]{2,}/g) || []) {
      if (/^v\d{2}$/i.test(word)) continue;
      pushAspect(aspects, word, [word]);
    }
  }
  return aspects;
}

function pushAspect(aspects, label, rawWords) {
  const words = [];
  for (const value of rawWords) {
    const text = normalizeText(value);
    if (text && !STOP.has(text) && !words.includes(text)) words.push(text);
  }
  const name = String(label || words[0] || "").trim();
  if (!name || !words.length || aspects.some((item) => item.label === name)) return;
  aspects.push({ label: name, words });
}

function eventDocuments(library) {
  const documents = [];
  for (const interval of library.intervals) {
    for (const event of interval.events) {
      const action = normalizeName(event.actionName);
      documents.push({
        caseId: interval.caseId,
        installationGroup: interval.installationGroup,
        sourceCaseMode: interval.sourceCaseMode,
        caseUrl: interval.caseUrl,
        caseNote: interval.caseNote,
        interval,
        event,
        boards: interval.boards.filter((board) => board.eventId === event.id),
        drawings: interval.drawings.filter((item) => normalizeName(item.actionName) === action),
        pairs: interval.pairs.filter((item) => item.names.some((name) => normalizeName(name) === action)),
      });
    }
  }
  return documents;
}

function expressionWeights(documents, aspects) {
  const expressions = new Set();
  for (const aspect of aspects) {
    for (const word of aspect.words) {
      expressions.add(word);
      for (const token of tokenize(word)) {
        if (token.length >= 3 || LOCATOR.has(token)) expressions.add(token);
      }
    }
  }
  const weights = new Map();
  for (const expression of expressions) {
    let count = 0;
    for (const doc of documents) {
      if (documentFields(doc).some((field) => fieldHits(field.text, expression))) count += 1;
    }
    const idf = Math.log((documents.length + 1) / (count + 0.5));
    weights.set(expression, { idf, generic: count / Math.max(documents.length, 1) > 0.2 });
  }
  return weights;
}

function scoreDocument(doc, aspects, weights) {
  const fields = documentFields(doc);
  const byStem = new Map();
  const byAspect = new Map();
  const allHits = [];
  for (const aspect of aspects) {
    for (const word of aspect.words) {
      const tokens = tokenize(word).filter((token) => token.length >= 3 || LOCATOR.has(token));
      for (const field of fields) {
        const candidates = [];
        const kind = fieldHits(field.text, word);
        if (kind === "phrase" || (kind === "word" && tokens.length <= 1)) {
          candidates.push({ score: hitValue(weights.get(word), field, kind), field, word, kind });
        }
        for (const token of tokens) {
          if (!fieldHits(field.text, token)) continue;
          candidates.push({ score: hitValue(weights.get(token), field, "word"), field, word: token, kind: "word" });
        }
        for (const candidate of candidates) {
          if (!candidate.score) continue;
          const key = stem(candidate.word);
          const previous = byStem.get(key);
          if (!previous || candidate.score > previous.score) byStem.set(key, candidate);
          const aspectHit = byAspect.get(aspect.label);
          if (!aspectHit || candidate.score > aspectHit.score) byAspect.set(aspect.label, candidate);
          allHits.push({
            aspect: aspect.label,
            expression: word,
            token: candidate.word,
            tokenCount: Math.max(tokens.length, 1),
            kind: candidate.kind,
            score: candidate.score,
            field: candidate.field,
          });
        }
      }
    }
  }
  const ranked = [...byStem.values()].sort((a, b) => b.score - a.score);
  const stems = [...byStem.entries()].map(([key, candidate]) => ({ key, word: candidate.word, score: candidate.score }));
  if (!ranked.length) return { doc, score: 0, aspects: new Set(), hits: byAspect, stems, allHits };
  const score = ranked[0].score + ranked.slice(1, 4).reduce((sum, item) => sum + item.score * 0.25, 0);
  return { doc, score, aspects: new Set(byAspect.keys()), hits: byAspect, stems, allHits };
}

function hitValue(weight, field, kind) {
  if (!weight?.idf) return 0;
  return weight.idf * (weight.generic ? 0.2 : 1) * field.weight * (kind === "phrase" ? 1.25 : 1);
}

function documentFields(doc) {
  const fields = [{ name: "actionName", text: cleanName(doc.event.actionName), weight: 4, eventId: doc.event.id }];
  for (const board of doc.boards) {
    fields.push({ name: "boardTitle", text: board.title, weight: 3.5, eventId: doc.event.id, boardId: String(board.id) });
  }
  for (const drawing of doc.drawings) {
    fields.push({ name: "drawing", text: drawing.actionName, weight: 2, eventId: doc.event.id });
  }
  for (const pair of doc.pairs) {
    fields.push({ name: "actionPair", text: pair.names.join(" / "), weight: 2, eventId: doc.event.id });
  }
  if (doc.caseNote) fields.push({ name: "caseNote", text: doc.caseNote, weight: 1, eventId: doc.event.id });
  return fields;
}

function fieldHits(text, expression) {
  const field = tokenize(text);
  const words = tokenize(expression);
  if (!field.length || !words.length) return null;
  if (words.length > 1 && hasSequence(field, words)) return "phrase";
  if (words.every((word) => field.some((token) => sameStem(token, word)))) return "word";
  return null;
}

function searchCondition(aspect) {
  const phrases = aspect.words.map((phrase) => tokenize(phrase));
  const tokens = phrases.flat();
  // A preceding step or a stated condition of the material is context for the
  // requested action. Either one by itself would produce an unrelated reference.
  const contextOnly = /(?:之前|以前|以后|之后|完成后|完后|时)$/.test(aspect.label)
    || /^(?:藏在|埋在|嵌在|露在|预埋|原有|已有).+/.test(aspect.label)
    || /^(?:before|prior to|following|after|hidden|concealed|embedded|buried|existing|pre-existing)\b/i.test(aspect.label)
    || /^\w+\s+(?:hidden|concealed|embedded|buried)\b/i.test(aspect.label);
  const detail = contextOnly || isMeasurementAspect(aspect)
    || /同样的.{0,8}(?:做法|方式)|是否已经|有没有完成|插到底|能不能确认.*完工|胶种|会不会.*滑|圆不圆|是不是圆角|能否.*咬合|\b(?:fully inserted|bottomed out|end stop|whether.*completed)\b/i.test(aspect.label);
  const intent = tokens.some((word) => actionTerm(word) === "attempt")
    || /试着|尝试|试图|试插/.test(aspect.label);
  const locate = /找准|定位|摆到|放到|放在|放至|搁到|对准位置|^(?:position|locate|place|align)\b/i.test(aspect.label)
    || phrases.some((phrase) => phrase.some((word) => ["below", "underneath", "beneath", "above"].includes(word)) && phrase.includes("tool"));
  const tool = tokens.includes("tool") && /工具|钉枪|tool/.test(aspect.label);
  return { label: aspect.label, phrases, tokens, detail, intent, locate, tool };
}

function subjectToken(word) {
  const root = stem(word);
  return SUBJECT_TERMS.get(root) || root;
}

function actionTerm(word) {
  const root = stem(word);
  return ACTION_TERMS.get(root) || ACTION_TERMS.get(root + "e");
}

function subjectInTitle(nouns, subject) {
  return nouns.has(subject) || subject === "table" && nouns.has("turntable");
}

function actionsInTitle(words) {
  const action = (word) => word ? actionTerm(word) || stem(word) : "";
  const first = action(words[0]);
  if (first !== "attempt") return new Set([first]);
  const attempted = words.slice(1).map(actionTerm).find(Boolean);
  return new Set(attempted ? [first, attempted] : [first]);
}

function requestedAction(condition, word) {
  const root = stem(word);
  const action = actionTerm(word);
  if (condition.tool && (action === "nail" || action === "drill")) return null;
  if (TITLE_FILLER.has(root) && action !== "position") return null;
  if (action === "position" && !condition.locate && (
    /标出|标记|标注|\b(?:mark|marking|label|labeling|labelling)\b/i.test(condition.label)
    || !condition.phrases.some((phrase) => phrase[0] === word))) return null;
  return action || root;
}

function relevantSubjects(phrase, action) {
  return phrase.filter((word) => {
    const root = stem(word);
    return root !== action && actionTerm(word) !== action
      && !TITLE_FILLER.has(root) && !["attempt", "try"].includes(root);
  }).map(subjectToken);
}

function actionMatch(title, conditions) {
  const words = tokenize(title);
  const lead = actionsInTitle(words);
  const nouns = new Set(words.map(subjectToken));
  let actions = 0;
  let entities = 0;
  for (const condition of conditions) {
    if (condition.detail) continue;
    if (condition.intent && !lead.has("attempt")) continue;
    const service = [...lead].find((key) => key && key !== "attempt" && (key === "position" && condition.locate
      || condition.tokens.some((word) => requestedAction(condition, word) === key)));
    if (service) {
      const sameActionPhrases = condition.phrases.filter((phrase) =>
        phrase.some((word) => requestedAction(condition, word) === service));
      const namedObjects = sameActionPhrases.map((phrase) => relevantSubjects(phrase, service)).filter((terms) => terms.length);
      const separateObjects = relevantSubjects(condition.tokens, service)
        .filter((term) => term.length >= 3 && !GENERIC.has(term) && !MODIFIER.has(term) && !actionTerm(term));
      // A short verb alternative must not override a fuller phrase naming its object.
      if (namedObjects.length && !namedObjects.some((terms) => terms.every((term) => subjectInTitle(nouns, term)))) continue;
      if (!namedObjects.length && separateObjects.length && !separateObjects.some((term) => subjectInTitle(nouns, term))) continue;
      actions += 1;
    }
    // Count a complete noun phrase once, rather than counting how many synonyms hit.
    const direct = condition.phrases.some((phrase) => {
      const terms = relevantSubjects(phrase, service || "");
      return terms.length >= 2
        && terms.some((term) => !GENERIC.has(term) && !MODIFIER.has(term))
        && terms.every((term) => subjectInTitle(nouns, term));
    });
    const merged = [...new Set(condition.tokens.map(subjectToken))];
    const matched = merged.filter((term) => subjectInTitle(nouns, term) && !TITLE_FILLER.has(term));
    if (lead.has("operate") && (condition.tool || /钻头|驱动器/.test(condition.label))
      && matched.some((term) => !GENERIC.has(term))) actions += 1;
    if (direct || (matched.length >= 2 && matched.some((term) => !GENERIC.has(term) && !MODIFIER.has(term)))) entities += 1;
  }
  return { actions, entities };
}

function compareActionMatches(a, b) {
  return b.actions - a.actions || b.entities - a.entities;
}

function titleExplainsReference(item, conditions) {
  if (!memberAligns(item.doc.event.actionName)) return false;
  if (conditions.some((condition) => condition.intent && !condition.detail)) return false;
  const fields = groundedAspects([item], conditions.map((condition) => ({
    label: condition.label,
    words: condition.detail ? [] : condition.phrases.map((phrase) => phrase.join(" ")),
  })));
  const title = fields.filter((hit) => hit.field.name === "actionName" || hit.field.name === "boardTitle");
  const salient = (word) => !GENERIC.has(stem(word)) && !MODIFIER.has(stem(word)) && !TITLE_FILLER.has(stem(word));
  return title.some((hit) => hit.tokens.length >= 2 && hit.tokens.some(salient));
}

function groupCandidates(candidates) {
  const groups = new Map();
  for (const item of candidates) {
    const shared = candidates.filter((other) => other.doc.interval === item.doc.interval);
    const key = shared.length > 1
      ? `interval|${item.doc.caseId}|${item.doc.event.start}|${item.doc.event.end}`
      : `action|${item.doc.caseId}|${normalizeName(item.doc.event.actionName)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.values()];
}

function presentGroups(groups, aspects, actionMatches) {
  const matchFor = (item) => actionMatches.get(item) || { actions: 0, entities: 0 };
  const compareItems = (a, b) => compareActionMatches(matchFor(a), matchFor(b)) || b.score - a.score;
  const sorted = groups
    .map((items) => {
      const ordered = [...items].sort(compareItems);
      const [primary] = ordered;
      const grounded = groundedAspects([primary], aspects);
      const match = matchFor(primary);
      return {
        items: ordered,
        score: groupScore(items),
        hasBoard: primary.doc.boards.length > 0,
        key: `${primary.doc.caseId}|${normalizeName(primary.doc.event.actionName)}`,
        match,
        grounded,
        show: match.actions > 0 || grounded.length > 0,
      };
    })
    .sort((a, b) => {
      const byAction = compareActionMatches(a.match, b.match);
      if (byAction) return byAction;
      const place = (group) => group.grounded.some((hit) => hit.tokens.some((token) => LOCATOR.has(token))) ? 1 : 0;
      if (b.grounded.length !== a.grounded.length) return b.grounded.length - a.grounded.length;
      if (place(b) !== place(a)) return place(b) - place(a);
      if (b.hasBoard !== a.hasBoard) return b.hasBoard - a.hasBoard;
      if (Math.abs(b.score - a.score) > 0.25) return b.score - a.score;
      return a.items[0].doc.caseId.localeCompare(b.items[0].doc.caseId);
    });
  const rankedShown = [];
  const seen = new Set();
  for (const group of sorted) {
    if (!group.show || seen.has(group.key)) continue;
    seen.add(group.key);
    rankedShown.push(group);
    if (rankedShown.length === 3) break;
  }
  const shown = [];
  const covered = new Set();
  const best = sorted[0]?.match;
  for (const group of rankedShown) {
    if (best?.actions && best.actions === group.match.actions && best.entities > group.match.entities) continue;
    const novel = group.grounded.some((hit) => !covered.has(hit.label));
    if (!novel && shown.length) continue;
    for (const hit of group.grounded) covered.add(hit.label);
    shown.push(group);
  }
  const omitted = sorted
    .filter((group) => !shown.includes(group))
    .slice(0, 5)
    .map((group) => ({
      caseId: group.items[0].doc.caseId,
      actionName: cleanName(group.items[0].doc.event.actionName),
      reason: group.show ? "This related result ranked below the matches closest to the requested component and action." : "Only isolated search words matched, so the requested component and action could not be verified.",
      lexical: lexicalBasis(group.items),
    }));
  return { shown: shown.map((group) => presentGroup(group.items, group.grounded, aspects)), omitted };
}

function groundedAspects(items, aspects) {
  const fields = items.flatMap((item) => documentFields(item.doc));
  const grounded = [];
  for (const aspect of aspects) {
    if (isMeasurementAspect(aspect)) continue;
    const expressions = aspect.words.map(parseExpression).filter((item) => item.content.length);
    const locators = [...new Set(expressions.flatMap((item) => item.content.filter((word) => LOCATOR.has(word))))];
    const actions = [...new Set(expressions.flatMap((item) => item.content.filter((word) => !LOCATOR.has(word) && !GENERIC.has(stem(word)) && !MODIFIER.has(stem(word)))))];
    const bareLocator = expressions.some((item) => item.content.length === 1 && LOCATOR.has(item.content[0]));
    const bareAction = expressions.some((item) => item.content.length === 1 && actions.some((word) => sameStem(word, item.content[0])));
    for (const expression of expressions) {
      const field = fields.find((item) => fieldSupports(item.text, expression, expressions, locators, actions, bareLocator && bareAction));
      if (!field) continue;
      const overlap = supportOverlap(field.text, expression) || [];
      const fieldTokens = tokenize(field.text);
      const tokens = [...overlap];
      if (bareLocator && bareAction) {
        for (const word of [...actions, ...locators]) {
          if (tokenIn(fieldTokens, word) && !tokens.some((token) => sameStem(token, word))) tokens.push(word);
        }
      }
      grounded.push({ label: aspect.label, expression: expression.raw, tokens, field });
      break;
    }
  }
  return grounded;
}

function parseExpression(raw) {
  const content = tokenize(raw).filter((word) => word.length >= 3 || LOCATOR.has(word));
  const salient = content.filter((word) => !GENERIC.has(stem(word)));
  return { raw, content, salient };
}

function supportOverlap(text, expression) {
  const field = tokenize(text);
  if (!expression.content.length) return null;
  const locators = expression.content.filter((word) => LOCATOR.has(word));
  if (locators.some((word) => !tokenIn(field, word))) return null;
  const direct = expression.content.filter((word) => tokenIn(field, word));
  const viaFamily = expression.content.filter((word) => !tokenIn(field, word) && sameMemberFamily(field, word));
  const familyBacked = viaFamily.length === 0 || direct.some((word) => !GENERIC.has(stem(word)));
  const overlap = familyBacked ? [...direct, ...viaFamily] : direct;
  const salientOverlap = overlap.filter((word) => !GENERIC.has(stem(word)) && !MODIFIER.has(stem(word)));
  const actionOverlap = salientOverlap.filter((word) => !LOCATOR.has(word));
  if (!actionOverlap.length) {
    const phrase = expression.content.length >= 2
      && expression.content.every((word) => tokenIn(field, word))
      && hasSequence(field, expression.content);
    if (!phrase) return null;
    return expression.content;
  }
  if (expression.content.length >= 2 && overlap.length < 2) return null;
  const actions = expression.salient.filter((word) => !MODIFIER.has(stem(word)) && !LOCATOR.has(word));
  if (actions.length >= 2 && actionOverlap.length < 2) return null;
  return salientOverlap;
}

function fieldSupports(text, expression, expressions, locators, actions, requireBoth) {
  if (!memberAligns(text)) return false;
  if (resultOnly(expression) && activeFamilies.size && ![...sourceFamilies(text)].some((family) => activeFamilies.has(family))) return false;
  if (fragmentVeto(expression, expressions, text)) return false;
  const overlap = supportOverlap(text, expression);
  if (!overlap) return false;
  if (!requireBoth) return true;
  const field = tokenize(text);
  return locators.some((word) => tokenIn(field, word)) && actions.some((word) => tokenIn(field, word));
}

function fragmentVeto(expression, expressions, text) {
  if (expression.content.length !== 1) return false;
  const token = expression.content[0];
  if (LOCATOR.has(token)) return true;
  return expressions.some((parent) => {
    if (parent === expression || parent.content.length < 2) return false;
    if (!sameStem(parent.content[0], token)) return false;
    return !supportOverlap(text, parent);
  });
}

function tokenIn(field, word) {
  return field.some((token) => sameStem(token, word));
}

function sameStem(left, right) {
  const a = stem(left);
  const b = stem(right);
  return a === b || `${a}e` === b || a === `${b}e`;
}

function isMeasurementAspect(aspect) {
  return DIMENSION_ASK.test(aspect.label)
    || MEASUREMENT_TERM.test(`${aspect.label} ${aspect.words.join(" ")}`);
}

function lexicalBasis(items) {
  const fields = [];
  for (const item of items) {
    for (const [label, hit] of item.hits || []) {
      fields.push(`For “${label},” the search word “${hit.word}” appears in the ${fieldName(hit.field.name)} “${hit.field.text}.”`);
    }
  }
  return [...new Set(fields)].join("");
}

function groupScore(items) {
  const byStem = new Map();
  for (const item of items) {
    for (const hit of item.stems || []) {
      const previous = byStem.get(hit.key);
      if (!previous || hit.score > previous.score) byStem.set(hit.key, hit);
    }
  }
  const ranked = [...byStem.values()].sort((a, b) => b.score - a.score);
  return ranked.length ? ranked[0].score + ranked.slice(1, 4).reduce((sum, hit) => sum + hit.score * 0.25, 0) : 0;
}

function presentGroup(items, grounded = [], aspects = []) {
  const ordered = items;
  const primary = ordered[0];
  const primaryName = cleanName(primary.doc.event.actionName);
  const events = [];
  const boards = [];
  const drawings = [];
  const pairs = [];
  const sourceFields = [];
  const seen = new Set();
  for (const item of ordered) {
    const event = item.doc.event;
    if (!seen.has(event.id)) {
      seen.add(event.id);
      events.push(event);
    }
    for (const board of item.doc.boards) {
      if (seen.has(`board:${board.id}`)) continue;
      seen.add(`board:${board.id}`);
      boards.push(board);
    }
    for (const drawing of item.doc.drawings) {
      if (!seen.has(drawing.url)) {
        seen.add(drawing.url);
        drawings.push(drawing);
      }
    }
    for (const pair of item.doc.pairs) {
      if (!seen.has(pair.id)) {
        seen.add(pair.id);
        pairs.push(pair);
      }
    }
  }
  for (const hit of grounded) {
    sourceFields.push({
      aspect: hit.label,
      word: hit.tokens.join(", "),
      field: hit.field.name,
      text: hit.field.text,
      eventId: hit.field.eventId,
      boardId: hit.field.boardId || null,
    });
  }
  const note = ordered.map((item) => item.doc.caseNote).find(Boolean) || null;
  if (note && !sourceFields.some((field) => field.field === "caseNote" && field.text === note)) {
    sourceFields.push({ aspect: null, field: "caseNote", text: note, eventId: primary.doc.event.id, boardId: null });
  }
  const facts = events.map((event) => `${primary.doc.caseId} ${cleanName(event.actionName)}, ${formatTime(event.start)}–${formatTime(event.end)} s, event ${event.id}.`);
  for (const field of sourceFields) {
    if (field.field === "caseNote") facts.push(field.text);
    else facts.push(`${fieldName(field.field)}: ${field.text}`);
  }
  const links = [];
  for (const board of boards) {
    const actionName = cleanName(events.find((event) => event.id === board.eventId)?.actionName || board.title);
    links.push({
      label: "Open observation board",
      caseId: primary.doc.caseId,
      boardId: String(board.id),
      title: board.title,
      actionName,
      relation: actionName === primaryName ? "same-event" : "same-interval-other-action",
      url: board.url,
      thumbnail: board.thumbnail,
      start: board.start,
      end: board.end,
      sourceType: "observation-board",
    });
  }
  if (!links.length) {
    for (const drawing of drawings) {
      links.push({ label: "Open source drawing", caseId: primary.doc.caseId, title: drawing.actionName, relation: "drawing", url: drawing.url, thumbnail: drawing.url, sourceType: "drawing" });
    }
    for (const pair of pairs) {
      links.push({ label: "Open action pair", caseId: primary.doc.caseId, title: pair.names.join(" / "), relation: "action-pair", url: pair.url, sourceType: "action-pair" });
    }
  }
  if (!links.length) {
    links.push({ label: "Open case page", caseId: primary.doc.caseId, title: primary.doc.caseId, relation: "case", url: primary.doc.caseUrl, sourceType: "case" });
  }
  const judged = judgeConditions(aspects, primaryName, ordered);
  const canBorrow = judged.canBorrow;
  const doesNotSay = judged.doesNotSay;
  return {
    caseId: primary.doc.caseId,
    installationGroup: primary.doc.installationGroup,
    sourceCaseMode: primary.doc.sourceCaseMode || "",
    groupNote: groupNote(primary.doc),
    events: events.map((event) => ({ id: event.id, actionName: cleanName(event.actionName), start: event.start, end: event.end })),
    boards: boards.map((board) => ({
      boardId: String(board.id),
      title: board.title,
      relation: cleanName(events.find((event) => event.id === board.eventId)?.actionName || board.title) === primaryName ? "same-event" : "same-interval-other-action",
      eventId: board.eventId,
    })),
    matchBasis: `${canBorrow}${doesNotSay}`,
    canBorrow,
    doesNotSay,
    evidence: `Recorded action: ${primaryName}`,
    judgments: judged.judgments,
    titleLimit: judged.titleLimit,
    supportedFacts: [...new Set(facts)],
    sourceFields,
    caseNote: note,
    links,
  };
}

function fieldName(name) {
  return { actionName: "action name", boardTitle: "board title", drawing: "source drawing", actionPair: "action pair", caseNote: "case note" }[name] || name;
}

const RESULT_WORD = new Set(["trim", "shape", "round", "roundover", "profile", "corner", "finish", "complete", "mould", "mold", "interlock", "install"]);
const RESULT_LABEL = /修形|修完|修一|圆角|倒圆|成品|形状|咬合|加工完|完工|收尾|完成|做完|装上/;
const MEMBER_FAMILIES = [
  ["timber", ["timber", "wood", "beam", "lath"]],
  ["fibre", ["fibre", "fiber"]],
  ["plate", ["plate", "panel"]],
];
let activeFamilies = new Set();

function groupNote(doc) {
  const installation = doc.installationGroup || "Unspecified";
  const source = doc.sourceCaseMode || "未标明";
  return `Installation group: ${installation}. Source case: ${source}. These labels do not identify the operator for this specific interval.`;
}

function familiesFromQuestion(query, aspects) {
  const found = new Set();
  const english = aspects.flatMap((aspect) => aspect.words).join(" ");
  if (/木梁|木件|木条|木板|木材|木头|木构|木/.test(query) || /\b(timber|wood|beam|lath)\b/i.test(english)) found.add("timber");
  if (/纤维/.test(query) || /\bfibre|fiber\b/i.test(english)) found.add("fibre");
  if (/板件|板块/.test(query) || /\bpanel|plate\b/i.test(english)) found.add("plate");
  return found;
}

function sourceFamilies(text) {
  const tokens = tokenize(text).map(stem);
  const found = new Set();
  for (const [name, words] of MEMBER_FAMILIES) {
    if (words.some((word) => tokens.some((token) => sameStem(token, word)))) found.add(name);
  }
  return found;
}

function sameMemberFamily(field, word) {
  const family = familyName(word);
  return Boolean(family) && field.some((token) => familyName(token) === family);
}

function familyName(word) {
  const token = stem(word);
  for (const [name, words] of MEMBER_FAMILIES) {
    if (words.some((item) => sameStem(item, token))) return name;
  }
  return "";
}

function resultOnly(expression) {
  const meaningful = expression.content.filter((word) => !LOCATOR.has(word));
  return meaningful.length > 0 && meaningful.every((word) => RESULT_WORD.has(stem(word)));
}

function memberAligns(text) {
  const source = sourceFamilies(text);
  if (!activeFamilies.size || !source.size) return true;
  for (const family of source) if (activeFamilies.has(family)) return true;
  return false;
}

function machiningEndPhrase(actionName) {
  const tokens = tokenize(actionName).map(stem);
  const machine = tokens.some((token) => ["machine", "mill", "cut"].includes(token));
  const timber = tokens.some((token) => ["timber", "wood", "beam"].includes(token));
  const end = tokens.some((token) => token === "end");
  return machine && timber && end ? "machining a timber end" : "";
}

const ACTION_WORD = new Set(["machine", "mill", "cut", "fasten", "fix", "attach", "install", "finish", "hold", "nail", "drill", "work", "trim", "shape", "operate", "raise", "guide", "carry"]);

function titleReading(actionName) {
  if (machiningEndPhrase(actionName)) return "木件端部加工";
  const tokens = tokenize(actionName).map(stem);
  if (tokens.includes("fasten") && tokens.includes("connector")) return "fastening a connector";
  return "";
}

function aspectHeldByTitle(aspect, actionName) {
  const expressions = aspect.words.map(parseExpression).filter((item) => item.content.length);
  const field = tokenize(actionName);
  const specific = [...new Set(expressions.flatMap((item) => item.content.filter((word) => !ACTION_WORD.has(stem(word)) && !LOCATOR.has(word) && !GENERIC.has(stem(word)) && !RESULT_WORD.has(stem(word)))))];
  if (specific.length) return specific.every((word) => tokenIn(field, word) || sameMemberFamily(field, word));
  return expressions.some((item) => item.content.every((word) => tokenIn(field, word) || sameMemberFamily(field, word)));
}

function visitorClauses(query) {
  return String(query || "")
    .split(/[，、。？！?]/)
    .map((clause) => clause.trim())
    .filter((clause) => clause && !/哪张图|有没有图|什么图/.test(clause))
    .map((clause) => clause.replace(/^(?:我想|然后|能看出来|能看出)/, "").replace(/(?:吗|了|呢|啊|呀|的)+$/g, "").trim())
    .filter(Boolean);
}

function clauseCovered(clause, aspects, references) {
  const held = aspects.filter((aspect) => references.some((reference) => {
    const name = reference.events[0]?.actionName || "";
    const judgment = (reference.judgments || []).find((item) => item.label === aspect.label);
    return judgment?.state === "supported" && aspectHeldByTitle(aspect, name);
  }));
  if (held.some((aspect) => clause.includes(aspect.label) || aspect.label.includes(clause))) return true;
  const addsResult = /装|固定|咬合|完工|收尾|完成|做完|加工完/.test(clause);
  return !addsResult && references.some((reference) => machiningEndPhrase(reference.events[0]?.actionName || "")) && /加工/.test(clause) && /端/.test(clause);
}

function evidenceLabels(labels) {
  return [...new Set(labels.map((label) => label.trim()))].filter((label) => label &&
    !/^(?:(?:请|想|帮我)?(?:看|找|参考|给)(?:一个|一张|一下)?(?:类似的)?(?:图|记录|案例|来源)|有没有(?:类似)?(?:的)?(?:图|记录|案例)|同样的(?:连接)?(?:做法|方式))[？?。]*$/.test(label));
}

function quotedLabels(labels) {
  return labels.map((label) => `“${label}”`).join(", ");
}

function designGap(base, gaps) {
  const unmatched = base.aspects.map((item) => item.label);
  const labels = evidenceLabels(unmatched);
  const records = base.role === "human" || base.caseId
    ? "the searchable MultiCam action, board, and case records within the current filters"
    : "the searchable MultiCam action, board, and case records";
  const conclusion = labels.length
    ? `I could not find a record in ${records} that supports ${labels.length > 1 ? "all of these conditions: " : "the requested condition "}${quotedLabels(labels)}.`
    : `I could not find a matching reference in ${records}.`;
  return { ...base, status: "gap", conclusion, unmatched, gaps: [conclusion, ...gaps] };
}

function buildConclusion(query, aspects, references, unmatched, missingDimension) {
  const lines = [];
  for (const reference of references) {
    const event = reference.events[0];
    if (!event) continue;
    const name = event.actionName;
    const board = reference.links.find((link) => link.boardId && link.relation === "same-event");
    const inCase = reference.links[0]?.sourceType === "case";
    const place = board ? `${reference.caseId} board ${board.boardId}`
      : inCase ? `${reference.caseId} (${formatTime(event.start)}–${formatTime(event.end)} s)`
        : reference.caseId;
    const reading = titleReading(name);
    lines.push(reading ? `See ${place} for ${reading}` : `See ${place} for “${name}”`);
  }

  const missing = evidenceLabels(unmatched);
  const primary = tokenize(references[0]?.events[0]?.actionName || "");
  const foundActions = actionsInTitle(primary);
  const operation = query + " " + missing.join(" ");
  const insertionResult = /插到底|插紧|插到位|fully inserted|seated/i;
  const nailDepth = /多深|深度|depth|penetration/i;
  const adhesiveType = /胶种|胶的类型|哪种胶|环氧|聚氨酯|epoxy|polyurethane|adhesive type/i;
  let covered;
  if (foundActions.has("attempt") && insertionResult.test(operation)) {
    lines.push("The record shows an attempt. The available evidence does not establish that the joint was fully inserted");
    covered = insertionResult;
  } else if (foundActions.has("position") && /钉进|打钉|入钉|nail|penetration/i.test(operation) && nailDepth.test(operation)) {
    lines.push("The board shows the tool being positioned. The record does not establish that nailing followed or report the nail penetration depth");
    covered = nailDepth;
  } else if (foundActions.has("apply") && adhesiveType.test(operation)) {
    lines.push("The record does not identify the adhesive or establish its order relative to the next operation");
    covered = /胶种|胶的类型|哪种胶|环氧|聚氨酯|epoxy|polyurethane|adhesive type|先.{0,4}[涂施]胶/i;
  }
  const remaining = missing.filter((label) => !covered?.test(label));
  if (!missing.length && !covered) {
    remaining.push(...visitorClauses(query).filter((clause) =>
      /咬合|完工|收尾|完成|做完|加工完|装上|钢板|远路|圆角|胶|温度|接着|先.*再|顺序|滑动|侧|压力|承重/i.test(clause)
      && !clauseCovered(clause, aspects, references)));
  }
  if (remaining.length) {
    lines.push(`The available records do not confirm ${quotedLabels([...new Set(remaining)])}`);
  }
  if (missingDimension && !covered && !aspects.some((aspect) => remaining.includes(aspect.label) && isMeasurementAspect(aspect))) {
    lines.push("The available records do not give the requested measurement");
  }
  return lines.length ? lines.join(". ") + "." : "";
}

function judgeConditions(aspects, actionName, items) {
  const texts = items.flatMap((item) => documentFields(item.doc))
    .filter((field) => field.name === "actionName" || field.name === "boardTitle")
    .filter((field) => field.text === actionName || cleanName(field.text) === actionName)
    .map((field) => field.text);
  const judgments = [];
  for (const aspect of aspects) {
    const verdict = isMeasurementAspect(aspect)
      ? { state: "absent" }
      : verdictFor(aspect, texts);
    const state = verdict.state === "supported" ? "supported" : verdict.state === "partial" ? "partial" : "absent";
    const line = state === "supported"
      ? `The action name “${actionName}” supports “${aspect.label}”.`
      : state === "partial"
        ? `The action name “${actionName}” supports only part of “${aspect.label}”.`
        : `The action name does not record “${aspect.label}”.`;
    judgments.push({ label: aspect.label, state, line });
  }
  const supported = judgments.filter((item) => item.state === "supported");
  const withheld = judgments.filter((item) => item.state !== "supported");
  const titleLimit = `The evidence here is the action title “${actionName}”. The lookup does not read annotations on the board image, so it cannot establish contact points or the finished shape.`;
  const canBorrow = supported.length
    ? `${supported.map((item) => item.line).join(" ")} ${titleLimit}`
    : `Recorded action: “${actionName}”. ${titleLimit}`;
  const doesNotSay = withheld.map((item) => item.line).join(" ");
  return { judgments, canBorrow, doesNotSay, titleLimit };
}

function verdictFor(aspect, texts) {
  const expressions = aspect.words.map(parseExpression).filter((item) => item.content.length);
  const alignedTexts = texts.filter((text) => memberAligns(text));
  const condition = searchCondition(aspect);
  const namesRobot = /机器人|机械臂/.test(aspect.label) || condition.tokens.some((word) => /^robots?$/.test(word));
  const knownActions = new Set(condition.tokens
    .filter((word) => actionTerm(word) && !(namesRobot && actionTerm(word) === "machine"))
    .map((word) => requestedAction(condition, word)).filter(Boolean));
  const timing = /之后|以后|完成后|完后|之前|以前|先[^，。]{1,18}再|同时|\b(?:after|before|then|simultaneously|while)\b/i;
  const needsTiming = timing.test(aspect.label);
  const canConfirm = (text) => {
    const titleActions = actionsInTitle(tokenize(text));
    const supportsAction = !knownActions.size || [...titleActions].some((action) => knownActions.has(action));
    return supportsAction && (!needsTiming || timing.test(text));
  };
  const resultWords = expressions.flatMap((item) => item.content.filter((word) => RESULT_WORD.has(stem(word))));
  const sourceHasResult = alignedTexts.some((text) => tokenize(text).some((token) => RESULT_WORD.has(stem(token))));
  const resultMissing = (RESULT_LABEL.test(aspect.label) && !sourceHasResult) || resultWords.some((word) => !alignedTexts.some((text) => fieldHas(text, word)));
  let partial = null;
  for (const expression of expressions) {
    const found = expression.content.filter((word) => alignedTexts.some((text) => fieldHas(text, word)));
    const missing = expression.content.filter((word) => !found.includes(word));
    if (!missing.length && found.length && !resultMissing && alignedTexts.some(canConfirm)) return { state: "supported" };
    if (found.length) partial = { state: "partial" };
  }
  if (resultMissing && (partial || expressions.some((item) => item.content.some((word) => alignedTexts.some((text) => fieldHas(text, word)))))) {
    return { state: "partial" };
  }
  return partial || { state: "absent" };
}

function fieldHas(text, word) {
  return tokenize(text).some((token) => sameStem(token, word));
}

function missingText(aspects, grounded, sourceFields) {
  const covered = new Set(grounded.map((hit) => hit.label));
  const missing = aspects.filter((aspect) => !covered.has(aspect.label));
  const measured = sourceFields.some((field) => DIMENSION_RECORD.test(field.text));
  const asked = aspects.some(isMeasurementAspect) || missing.some(isMeasurementAspect);
  const labels = missing.map((aspect) => `“${aspect.label}”`).join("、");
  const measure = asked && !measured ? "No measurement was recorded for the requested tightness, gap, force, or dimension." : "";
  if (!labels && !measure) return "The record supplies an action name. Counts, directions, spacing, and procedure remain unspecified.";
  const named = labels ? `The records do not confirm ${labels}. ` : "";
  return `${named}${measure}`;
}

function tokenize(value) {
  return normalizeText(value).split(" ").filter((word) => word && !STOP.has(word));
}

function hasSequence(field, words) {
  for (let index = 0; index <= field.length - words.length; index += 1) {
    if (words.every((word, offset) => sameStem(field[index + offset], word))) return true;
  }
  return false;
}

function stem(word) {
  if (word.length > 5 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith("es")) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith("s")) return word.slice(0, -1);
  return word;
}

function normalizeText(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function buildLibrary(catalogPath = CATALOG_PATH, siteRoot = SITE_ROOT) {
  const key = `${catalogPath}|${siteRoot}`;
  if (cached?.key === key) return cached.library;
  const catalog = loadCatalog(catalogPath);
  const published = publicSiteFiles(catalog);
  const cases = new Map();
  for (const item of catalog.cases) {
    cases.set(item.id, {
      id: item.id,
      installationGroup: item.installation_group,
      sourceCaseMode: item.source_case_mode || "",
      caseUrl: localUrl(item.case_page),
      readingNote: item.reading_note || "",
      eventCount: 0,
      boardCount: 0,
      drawingCount: 0,
      pairCount: 0,
      eventNames: "",
      openable: [localUrl(item.case_page)],
    });
  }
  const boardsByEvent = new Map();
  for (const board of catalog.observation_boards) {
    const list = boardsByEvent.get(board.eventId) || [];
    list.push(board);
    boardsByEvent.set(board.eventId, list);
    const row = cases.get(board.case);
    if (!row) continue;
    row.boardCount += 1;
    const url = localUrl(board.url);
    if (url) row.openable.push(url);
  }
  const drawings = new Map();
  for (const plate of catalog.drawing_plates?.plates || []) {
    const row = cases.get(plate.home);
    if (row) {
      row.drawingCount += 1;
      const file = plate.frames?.find((frame) => frame.file?.endsWith(".png"))?.file?.replace(/\.png$/, ".jpg")
        || plate.frames?.[0]?.file;
      if (file && siteAssetExists(siteRoot, `plates/click_rest/${file}`, published)) {
        const url = `/plates/click_rest/${file}`;
        row.openable.push(url);
        drawings.set(`${plate.home}|${normalizeName(plate.name)}`, { actionName: plate.name, url });
      }
    }
  }
  const pairsByAction = new Map();
  for (const pair of catalog.published_action_pairs || []) {
    for (const [index, name] of pair.names.entries()) {
      const caseId = pair.cases[index];
      const row = cases.get(caseId);
      if (row) row.pairCount += 1;
      const keyName = `${caseId}|${normalizeName(name)}`;
      const list = pairsByAction.get(keyName) || [];
      list.push({
        id: pair.id,
        names: pair.names.map(cleanName),
        cases: pair.cases,
        url: `/index.html#action-pair=${pair.id}`,
      });
      pairsByAction.set(keyName, list);
      if (row) row.openable.push(`/index.html#action-pair=${pair.id}`);
    }
  }
  const intervals = new Map();
  for (const event of catalog.action_wheel.named_events) {
    const row = cases.get(event.v_id);
    if (row) {
      row.eventCount += 1;
      row.eventNames += ` ${event.action_name}`;
    }
    const key = `${event.v_id}|${sourceName(event.video)}|${Number(event.start)}|${Number(event.end)}`;
    if (!intervals.has(key)) {
      intervals.set(key, {
        caseId: event.v_id,
        installationGroup: row?.installationGroup || "",
        sourceCaseMode: row?.sourceCaseMode || "",
        caseUrl: row?.caseUrl || `/index.html#${event.v_id}`,
        events: [],
        boards: [],
        drawings: [],
        pairs: [],
        caseNote: null,
      });
    }
    const bucket = intervals.get(key);
    bucket.events.push(event);
    for (const board of boardsByEvent.get(event.id) || []) {
      bucket.boards.push({
        ...board,
        relation: "same-event",
        url: localUrl(board.url),
        thumbnail: localThumbnail(siteRoot, board, published),
      });
    }
    const drawing = drawings.get(`${event.v_id}|${normalizeName(event.action_name)}`);
    if (drawing && !bucket.drawings.some((item) => item.url === drawing.url)) bucket.drawings.push(drawing);
    const pair = (pairsByAction.get(`${event.v_id}|${normalizeName(event.action_name)}`) || [])[0];
    if (pair && !bucket.pairs.some((item) => item.id === pair.id)) bucket.pairs.push(pair);
  }
  for (const bucket of intervals.values()) {
    attachSiblingBoards(bucket, catalog.observation_boards);
    bucket.caseNote = noteForInterval(cases.get(bucket.caseId)?.readingNote || "", bucket);
    bucket.events = bucket.events.map((event) => ({
      id: event.id,
      actionName: event.action_name,
      start: Number(event.start),
      end: Number(event.end),
    }));
  }
  const library = {
    summary: {
      cases: catalog.cases.length,
      events: catalog.action_wheel.named_events.length,
      boards: catalog.observation_boards.length,
      actionPairs: catalog.published_action_pairs.length,
      source: catalogPath,
    },
    cases: [...cases.values()].map((item) => ({ ...item, openable: [...new Set(item.openable)] })),
    intervals: [...intervals.values()],
  };
  cached = { key, library };
  return library;
}

function attachSiblingBoards(bucket, boards) {
  const eventIds = new Set(bucket.events.map((event) => event.id));
  const known = new Set(bucket.boards.map((board) => `${board.case}:${board.id}`));
  for (const board of boards) {
    if (board.case !== bucket.caseId || eventIds.has(board.eventId) || known.has(`${board.case}:${board.id}`)) continue;
    const same = bucket.events.some((event) => sourceName(event.video || "") === sourceName(board.source) && timesClose(event.start, event.end, board.sourceStart, board.sourceEnd));
    if (!same) continue;
    bucket.boards.push({
      ...board,
      relation: "same-interval-other-action",
      url: localUrl(board.url),
      thumbnail: null,
    });
  }
}

function noteForInterval(note, bucket) {
  const event = bucket.events[0];
  if (!event) return null;
  for (const match of note.matchAll(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)\s*s\b/g)) {
    if (!timesClose(match[1], match[2], event.start, event.end)) continue;
    const from = Math.max(note.lastIndexOf(". ", match.index), 0);
    const start = from === 0 ? 0 : from + 2;
    const end = note.indexOf(".", match.index + match[0].length);
    return note.slice(start, end === -1 ? note.length : end + 1).trim();
  }
  return null;
}

function localThumbnail(siteRoot, board, published) {
  const relative = `observation/boards/${board.case}/${board.id}.webp`;
  return siteAssetExists(siteRoot, relative, published) ? `/${relative}` : null;
}

function localUrl(url) {
  if (typeof url !== "string" || url === "") return "";
  const parsed = url.replace(PUBLIC_SITE_URL.slice(0, -1), "");
  if (parsed.startsWith("/#")) return `/index.html${parsed.slice(1)}`;
  if (parsed.startsWith("#")) return `/index.html${parsed}`;
  if (parsed.startsWith("/")) return parsed;
  return url;
}

function sourceName(value) {
  return String(value || "").replaceAll("\\", "/").split("/").pop();
}

function timesClose(start, end, otherStart, otherEnd) {
  return Math.abs(Number(start) - Number(otherStart)) <= 0.05 && Math.abs(Number(end) - Number(otherEnd)) <= 0.05;
}

function cleanName(name) {
  return String(name).replace(/^ACTION\s*\|\s*/, "");
}

function normalizeName(name) {
  return cleanName(name).toLowerCase().replace(/\s+/g, " ").trim();
}

function normalizeCase(value) {
  if (typeof value !== "string" || !/^V\d{2}$/i.test(value.trim())) return "";
  return value.trim().toUpperCase();
}

function caseMentioned(query) {
  const match = String(query).match(/\b(V\d{2})\b/i);
  return match ? match[1].toUpperCase() : "";
}

function formatTime(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value);
  return Number.isInteger(number) ? String(number) : String(Math.round(number * 100) / 100);
}
