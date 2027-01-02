import {createHash} from 'node:crypto';
import {readFile,realpath} from 'node:fs/promises';
import path from 'node:path';

// A running Node plugin retains the modules and package directory it loaded.
export async function installedRevision(root) {
  const hash = createHash('sha256').update(await realpath(root));
  for (const file of ['resource/rolecard/tavern-server/index.mjs','resource/rolecard/tavern-server/state.mjs',
    'resource/rolecard/tavern-server/host.mjs','resource/rolecard/tavern-server/session.mjs',
    'resource/rolecard/tavern-server/values.mjs',
    'resource/rolecard/tavern-server/nodes.mjs','resource/rolecard/tavern-server/director-api.mjs',
    'resource/rolecard/tavern-server/qwen-cues.mjs','preview/voice-server.mjs',
    'preview/js/manosaba-ai-vocabulary.js','preview/js/manosaba-ai-faces.js','preview/js/manosaba-ai-staging.js',
    'preview/js/manosaba-ai-compiler.js','preview/js/manosaba-ai-protocol.js','preview/js/manosaba-case-events.js',
    'preview/js/manosaba-case-event-data.js','preview/js/manosaba-case-cues.js','preview/js/manosaba-profile-revision.js',
    'preview/js/manosaba-trial.js','preview/js/manosaba-trial-partner.js','preview/js/manosaba-execution.js','preview/manosaba-trial.css',
    'preview/js/manosaba-verdict-data.js','preview/js/manosaba-verdict-map.js',
    'preview/js/manosaba-adv-flow.js','preview/js/manosaba-adv-index.js',
    'preview/js/manosaba-floor-replay.js','preview/js/manosaba-floor-dialogue.js','preview/js/manosaba-player-speech.js','preview/js/manosaba-parallel.js','preview/js/manosaba-mie-status.js','preview/js/manosaba-tavern-store.js',
    'preview/js/manosaba-run.js','preview/js/manosaba-performance.js','preview/js/manosaba-save-menu.js',
    'preview/js/manosaba-deduction.js','preview/js/manosaba-deduction-ui.js','preview/manosaba-deduction.css',
    'preview/js/manosaba-case-flow.js','preview/js/manosaba-case-routes.js','preview/js/manosaba-ritual-knowledge.js',
    'preview/js/manosaba-viewport.js','preview/js/manosaba-choice-input.js','preview/js/manosaba-player-profile.js',
    'preview/js/manosaba-player.js','preview/js/manosaba-stage-context.js','preview/js/manosaba-player-bridge.js','preview/js/manosaba-menu.js','preview/js/manosaba-activity-map.js','preview/manosaba-activity-map.css',
    'preview/js/manosaba-investigation.js','preview/js/manosaba-investigation-data.js','preview/js/manosaba-investigation-scenes.js',
    'preview/js/manosaba-investigation-stop.js',
    'preview/js/investigation/free-action.js','preview/js/investigation/process.js','preview/js/investigation/scope.js','preview/js/investigation/targets.js',
    'preview/js/manosaba-story-time.js','preview/js/manosaba-variable-review.js','preview/js/manosaba-bond-choices.js','preview/js/manosaba-flow.js',
    'preview/js/manosaba-calendar.js','preview/js/manosaba-first-chapter.js','preview/js/manosaba-scripted-days.js','preview/js/manosaba-lounge.js','preview/js/manosaba-outings.js','preview/js/manosaba-case-score.js','preview/js/manosaba-case-score-data.js',
    'preview/js/manosaba-relations.js','preview/js/manosaba-relation-view.js','preview/js/manosaba-prison-core.js',
    'preview/js/manosaba-relation-art.js','preview/js/manosaba-relation-scene.js',
    'preview/js/manosaba-overview.js','preview/js/manosaba-dossier.js','preview/js/manosaba-visits.js','preview/manosaba-overview.css',
    'preview/js/manosaba-imprint-page.js','preview/manosaba-imprints.css',
    'preview/js/manosaba-prison-model.js','preview/js/manosaba-floor-faces.js','preview/js/manosaba-floor-testimony.js','preview/js/manosaba-handbook.js']) {
    hash.update(await readFile(path.join(root,file)));
  }
  const manifest = await readFile(path.join(root,'asset-files.json')).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  return hash.update(manifest).digest('hex');
}
