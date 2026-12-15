'use strict';

((root, build) => {
  const models = build();
  if (typeof module === 'object' && module.exports) module.exports = models;
  else root.ColdCoffeeRelayModels = models;
})(globalThis, () => {
  const families = Object.freeze([
    Object.freeze({ key: 'astra', name: 'GPT-6.3 Astra', mark: 'A', rank: -1, match: k => k === 'gpt63astra' }),
    Object.freeze({ key: 'sol', name: 'GPT-6.2 Sol', mark: 'S', rank: 1, match: k => k === 'gpt62sol' }),
    Object.freeze({ key: 'glm54', name: 'GLM-5.4', mark: 'G', rank: 2, match: k => k === 'glm54' }),
    Object.freeze({ key: 'fable52', name: 'Claude Fable 5.2', mark: 'F', rank: 3, match: k => k === 'claudefable52' || k === 'fable52' }),
    Object.freeze({ key: 'gemini4', name: 'Gemini 4', mark: '4', rank: 4, match: k => /^gemini4(?:carbon|neon|hydrogen|argon)?$/.test(k) }),
    Object.freeze({ key: 'kimi31', name: 'Kimi K3.1 Pro', mark: 'K', rank: 5, match: k => k === 'kimik31pro' || k === 'kimi31pro' }),
    Object.freeze({ key: 'minimax4', name: 'MiniMax M4', mark: 'M', rank: 6, match: k => k === 'minimaxm4' || k === 'minimax4' || k === 'minimaxm4highspeed' || k === 'minimax4highspeed' }),
    Object.freeze({ key: 'qwen4max', name: 'Qwen4-Max', mark: 'Q', rank: 7, match: k => k === 'qwen4max' }),
  ]);
  // Old Astra and DeepSeek-V4.1-Flash-1214 stay selectable without claiming extra slots on the 8-card featured grid.
  const legacyAstra = Object.freeze({ key: 'astra62', name: 'GPT-6.2 Astra', rank: 0 });
  const deepseekFlash1214 = Object.freeze({ key: 'deepseek1214', name: 'DeepSeek-V4.1-Flash-1214', rank: 8 });
  const isDeepSeekFlash1214 = k => k === 'deepseekv41flash1214' || k === 'deepseekv41flash' || k === 'deepseekflash';
  function modelKey(value) {
    if (typeof value !== 'string') return '';
    const leaf = value.slice(value.lastIndexOf('/') + 1).toLowerCase();
    return leaf.replace(/(astra|sol)-\d{4}-\d{2}-\d{2}$/, '$1').replace(/[-. _]/g, '');
  }
  const candidates = model => typeof model === 'string' ? [model] : model && !model.group ? [model.id, model.name] : [];

  function familyFor(model) {
    for (const key of candidates(model).map(modelKey)) {
      if (key === 'gpt62astra') return legacyAstra;
      const match = families.find(family => family.match(key));
      if (match) return match;
      if (isDeepSeekFlash1214(key)) return deepseekFlash1214;
    }
  }

  function label(model) {
    return familyFor(model)?.name || (typeof model === 'string' ? model : model?.name || model?.id || '');
  }

  function rank(model) {
    const family = familyFor(model);
    if (family) return family.rank;
    const legacy = candidates(model).map(modelKey);
    if (legacy.includes('gpt6astra')) return 9;
    if (legacy.includes('gpt61sol')) return 10;
    if (legacy.includes('deepseekv41flash1017')) return 11;
    return 12;
  }

  // Display only: do not reorder the provider's data or the routing group members.
  function ordered(models) {
    return models.map(model => ({ model, rank: rank(model) }))
      .sort((a, b) => a.rank - b.rank).map(entry => entry.model);
  }

  function prefer(models, previous = '') {
    const idOf = model => typeof model === 'string' ? model : model.id;
    return models.find(model => idOf(model) === previous)
      || models.reduce((best, model) => !best || rank(model) < rank(best) ? model : best, undefined);
  }

  return Object.freeze({ families, familyFor, label, ordered, prefer });
});
