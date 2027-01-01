import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Sparkles,
  Move,
  RotateCw,
  Maximize2,
  Trash2,
  Copy,
  Play,
  Square,
  Crosshair,
  Car,
  Zap,
  RotateCcw,
} from 'lucide-react';
import type { GameRules, WeatherMode, WinConditionMode, WorldEntityInstance } from '../shared/types';
import type { CameraMode, GizmoMode, TelemetrySnapshot } from '../engine/sceneController';
import { FORGESCRIPT_EXAMPLES } from '../engine/scriptEngine';

export type DockTab = 'edit' | 'operate' | 'script' | 'rules';

interface BottomDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  tab: DockTab;
  onTabChange: (t: DockTab) => void;
  spawning: boolean;
  selectedEntity: WorldEntityInstance | null;
  telemetry: TelemetrySnapshot;
  gizmoMode: GizmoMode | null;
  onGizmoChange: (m: GizmoMode | null) => void;
  onScaleSelected: (s: number) => void;
  onDuplicateSelected: () => void;
  onGroundSelected: () => void;
  onDeleteSelected: () => void;
  onUpgradeSelectedAI?: () => void;
  cameraMode: CameraMode;
  onCameraModeChange: (m: CameraMode) => void;
  isDriving: boolean;
  onToggleDrive: () => void;
  onEntityAction: (action: string) => void;
  onFirePlasma: () => void;
  scriptDraft: string;
  onScriptDraftChange: (code: string) => void;
  onRunScript: () => void;
  scriptLogs: Array<{ text: string; isError?: boolean }>;
  rules: GameRules;
  onUpdateRules: (patch: Partial<GameRules>) => void;
  onResetWorld: () => void;
}

const TABS: Array<{ id: DockTab; label: string }> = [

  { id: 'edit', label: 'Edit' },
  { id: 'operate', label: 'Operate' },
  { id: 'script', label: 'Script' },
  { id: 'rules', label: 'Rules' },
];

export const BottomDock: React.FC<BottomDockProps> = ({
  collapsed,
  onToggleCollapse,
  tab,
  onTabChange,
  spawning,
  selectedEntity,
  telemetry,
  gizmoMode,
  onGizmoChange,
  onScaleSelected,
  onDuplicateSelected,
  onGroundSelected,
  onDeleteSelected,
  onUpgradeSelectedAI,
  cameraMode,
  onCameraModeChange,
  isDriving,
  onToggleDrive,
  onEntityAction,
  onFirePlasma,
  scriptDraft,
  onScriptDraftChange,
  onRunScript,
  scriptLogs,
  rules,
  onUpdateRules,
  onResetWorld,
}) => {
  return (
    <div className="fixed left-1/2 -translate-x-1/2 bottom-3 z-20 w-[min(940px,95vw)] flex flex-col items-center pointer-events-none">
      {/* Top Collapse Toggle Tab */}
      <div className="flex justify-center pointer-events-auto">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          className="inline-flex items-center gap-1.5 px-3.5 py-1 text-[11px] font-medium text-[#CBD2DE] hover:text-white bg-[#15181E]/92 border border-b-0 border-white/12 rounded-t-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {collapsed ? 'Show Dock' : 'Back to build'}
        </button>
      </div>

      {/* Main Solid-Alpha Dock Container (No backdrop-filter over WebGL!) */}
      <div
        className={`w-full pointer-events-auto bg-[#15181E]/94 border border-white/12 rounded-xl shadow-2xl overflow-hidden transition-all duration-150 ${
          collapsed ? 'hidden' : 'block'
        }`}
      >
        {/* Compact Segmented Mode Tabs */}
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/8 bg-[#101318]/90">
          <div role="tablist" className="flex items-center gap-1 overflow-x-auto">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={tab === t.id}
                onClick={() => onTabChange(t.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === t.id
                    ? 'bg-[#F59E0B] text-[#111317]'
                    : 'text-[#9BA3B2] hover:text-white hover:bg-white/6'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-[#9BA3B2] whitespace-nowrap truncate max-w-[280px]">
            {selectedEntity ? (
              <>
                <span className="text-[#ECEEF2] font-medium truncate">{selectedEntity.blueprint.name}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{telemetry.selectedHp}/{telemetry.selectedMaxHp} HP</span>
              </>
            ) : (
              <span>Click any object to inspect</span>
            )}
          </div>
        </div>

        {/* Tab Bodies */}
        <div className="p-3">
          {tab === 'edit' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onGizmoChange(gizmoMode === 'translate' ? null : 'translate')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    gizmoMode === 'translate' ? 'bg-[#F59E0B] text-[#111317]' : 'bg-[#1E222B] text-[#D6DCE6] hover:bg-[#2A303D]'
                  }`}
                >
                  <Move className="w-3.5 h-3.5" /> Move
                </button>
                <button
                  type="button"
                  onClick={() => onGizmoChange(gizmoMode === 'rotate' ? null : 'rotate')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    gizmoMode === 'rotate' ? 'bg-[#F59E0B] text-[#111317]' : 'bg-[#1E222B] text-[#D6DCE6] hover:bg-[#2A303D]'
                  }`}
                >
                  <RotateCw className="w-3.5 h-3.5" /> Rotate
                </button>
                <button
                  type="button"
                  onClick={() => onGizmoChange(gizmoMode === 'scale' ? null : 'scale')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    gizmoMode === 'scale' ? 'bg-[#F59E0B] text-[#111317]' : 'bg-[#1E222B] text-[#D6DCE6] hover:bg-[#2A303D]'
                  }`}
                >
                  <Maximize2 className="w-3.5 h-3.5" /> Scale
                </button>
              </div>

              {selectedEntity ? (
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-[#CBD2DE]">
                    <span>Scale</span>
                    <input
                      type="range"
                      min={0.4}
                      max={2.4}
                      step={0.05}
                      value={selectedEntity.scale}
                      onChange={(e) => onScaleSelected(Number(e.target.value))}
                      className="forge-slider w-24"
                    />
                    <span className="tabular-nums w-9 text-right">{selectedEntity.scale.toFixed(2)}x</span>
                  </label>
                  <button
                    type="button"
                    onClick={onGroundSelected}
                    className="px-2.5 py-1.5 text-xs bg-[#1E222B] hover:bg-[#2A303D] text-[#D6DCE6] rounded-md cursor-pointer whitespace-nowrap"
                  >
                    Ground
                  </button>
                  {onUpgradeSelectedAI && (
                    <button
                      type="button"
                      disabled={spawning}
                      onClick={onUpgradeSelectedAI}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#1E222B] hover:bg-[#2A303D] text-[#FBBF24] border border-[#F59E0B]/35 rounded-md cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> {spawning ? 'Refining...' : 'AI Upgrade'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onDuplicateSelected}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#1E222B] hover:bg-[#2A303D] text-[#D6DCE6] rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" /> Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#450A0A] hover:bg-[#7F1D1D] text-[#FCA5A5] rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              ) : (
                <span className="text-xs text-[#9BA3B2]">Select any 3D object in the arena to move, scale, duplicate, or delete.</span>
              )}
            </div>
          )}

          {tab === 'operate' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Camera selector */}
              <div className="flex items-center gap-1 p-0.5 bg-[#0D1015] rounded-lg">
                {(['orbit', 'chase', 'firstperson'] as CameraMode[]).map((cm) => (
                  <button
                    key={cm}
                    type="button"
                    onClick={() => onCameraModeChange(cm)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                      cameraMode === cm ? 'bg-[#262B35] text-white' : 'text-[#9BA3B2] hover:text-white'
                    }`}
                  >
                    {cm === 'orbit' ? 'Orbit' : cm === 'chase' ? 'Chase Cam' : 'First-Person'}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedEntity?.blueprint.physics.isDrivable && (
                  <button
                    type="button"
                    onClick={onToggleDrive}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                      isDriving ? 'bg-[#EF4444] text-white' : 'bg-[#F59E0B] text-[#111317]'
                    }`}
                  >
                    <Car className="w-3.5 h-3.5" />
                    {isDriving ? 'Exit Vehicle' : 'Drive Vehicle'}
                  </button>
                )}

                {selectedEntity && (
                  <>
                    <button
                      type="button"
                      onClick={() => onEntityAction('toggle_active')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1E222B] hover:bg-[#2A303D] text-white rounded-md cursor-pointer whitespace-nowrap"
                    >
                      {selectedEntity.state.active ? <Square className="w-3.5 h-3.5 text-[#F59E0B]" /> : <Play className="w-3.5 h-3.5 text-[#34D399]" />}
                      {selectedEntity.blueprint.id === 'cnc'
                        ? selectedEntity.state.active ? 'Stop CNC' : 'Run G-Code'
                        : selectedEntity.state.active ? 'Pause Motion' : 'Start Motion'}
                    </button>

                    {selectedEntity.blueprint.category === 'creature' && (
                      <button
                        type="button"
                        onClick={() => onEntityAction('barrage')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#DC2626] hover:bg-[#EF4444] text-white rounded-md cursor-pointer whitespace-nowrap"
                      >
                        <Zap className="w-3.5 h-3.5" /> Rail Barrage
                      </button>
                    )}

                    {!selectedEntity.blueprint.physics.isStatic && (
                      <button
                        type="button"
                        onClick={() => onEntityAction('launch')}
                        className="px-3 py-1.5 text-xs font-medium bg-[#1E222B] hover:bg-[#2A303D] text-[#D6DCE6] rounded-md cursor-pointer whitespace-nowrap"
                      >
                        Launch Impulse
                      </button>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={onFirePlasma}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#252A34] hover:bg-[#323947] text-[#F59E0B] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Crosshair className="w-3.5 h-3.5" /> Fire Bolt
                </button>
              </div>

              {selectedEntity && (
                <div className="w-full text-[11px] text-[#9BA3B2] flex items-center justify-between pt-1 border-t border-white/6">
                  <span>{selectedEntity.blueprint.controlsHint}</span>
                  {selectedEntity.blueprint.id === 'cnc' && (
                    <span className="tabular-nums text-[#F59E0B]">Pass {telemetry.selectedProgress}%</span>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'script' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {FORGESCRIPT_EXAMPLES.map((ex) => (
                      <button
                        key={ex.label}
                        type="button"
                        onClick={() => onScriptDraftChange(ex.code)}
                        className="px-2 py-1 text-[11px] text-[#CBD2DE] bg-[#1E222B] hover:bg-[#2A303D] rounded whitespace-nowrap cursor-pointer"
                      >
                        {ex.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={onRunScript}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-[#F59E0B] hover:bg-[#FBBF24] text-[#111317] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3 h-3" /> Run Script
                  </button>
                </div>
                <textarea
                  aria-label="ForgeScript editor"
                  value={scriptDraft}
                  onChange={(e) => onScriptDraftChange(e.target.value)}
                  rows={4}
                  spellCheck={false}
                  className="w-full p-2.5 text-xs font-mono-code bg-[#0C0E13] text-[#E5E9F0] border border-white/12 rounded-lg focus:outline-none focus:border-[#F59E0B] resize-none"
                />
              </div>

              <div className="flex flex-col bg-[#0C0E13] border border-white/10 rounded-lg p-2.5 h-[116px] overflow-y-auto forge-scroll">
                <span className="text-[11px] text-[#7E8796] mb-1">Script Output</span>
                {scriptLogs.length === 0 ? (
                  <span className="text-[11px] text-[#64748B]">
                    {selectedEntity ? 'Edit and run ForgeScript on the selected object.' : 'Select an object first to attach scripts.'}
                  </span>
                ) : (
                  scriptLogs.map((l, i) => (
                    <div
                      key={i}
                      className={`text-[11px] font-mono-code leading-snug ${
                        l.isError ? 'text-[#FCA5A5]' : 'text-[#A7F3D0]'
                      }`}
                    >
                      {l.text}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'rules' && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#CBD2DE]">
                  <span>Gravity</span>
                  <span className="tabular-nums">{rules.gravity.toFixed(1)} m/s²</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={40}
                  step={0.5}
                  value={rules.gravity}
                  onChange={(e) => onUpdateRules({ gravity: Number(e.target.value) })}
                  className="forge-slider w-full"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#CBD2DE]">
                  <span>Time Scale</span>
                  <span className="tabular-nums">{rules.timeScale.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={2.0}
                  step={0.05}
                  value={rules.timeScale}
                  onChange={(e) => onUpdateRules({ timeScale: Number(e.target.value) })}
                  className="forge-slider w-full"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#CBD2DE]">
                  <span>Time of Day</span>
                  <span className="tabular-nums">{Math.floor(rules.dayTime).toString().padStart(2, '0')}:00</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={0.5}
                  value={rules.dayTime}
                  onChange={(e) => onUpdateRules({ dayTime: Number(e.target.value) })}
                  className="forge-slider w-full"
                />
              </label>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Weather"
                  value={rules.weather}
                  onChange={(e) => onUpdateRules({ weather: e.target.value as WeatherMode })}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#0D1015] text-white border border-white/12 rounded-md"
                >
                  <option value="clear">Clear Sky</option>
                  <option value="dust">Dust Storm</option>
                  <option value="overcast">Overcast</option>
                  <option value="night">Night Mode</option>
                </select>
                <button
                  type="button"
                  onClick={onResetWorld}
                  title="Clear arena to empty proving ground"
                  aria-label="Clear arena"
                  className="p-2 bg-[#1E222B] hover:bg-[#2A303D] text-[#D6DCE6] rounded-md cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="col-span-full flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/8 text-xs">
                <label className="flex items-center gap-2 text-[#CBD2DE]">
                  <span>Win Rule</span>
                  <select
                    value={rules.winCondition}
                    onChange={(e) => onUpdateRules({ winCondition: e.target.value as WinConditionMode })}
                    className="px-2.5 py-1 text-xs bg-[#0D1015] text-white border border-white/12 rounded-md"
                  >
                    <option value="sandbox">Free Sandbox</option>
                    <option value="destroy_boss">Destroy ARC Queen</option>
                    <option value="score_target">Score Target (100)</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 text-[#CBD2DE]">
                  <span>Bounce</span>
                  <input
                    type="range"
                    min={0}
                    max={0.95}
                    step={0.05}
                    value={rules.bounceGlobal}
                    onChange={(e) => onUpdateRules({ bounceGlobal: Number(e.target.value) })}
                    className="forge-slider w-24"
                  />
                  <span className="tabular-nums w-8">{rules.bounceGlobal.toFixed(2)}</span>
                </label>

                <label className="flex items-center gap-2 text-[#CBD2DE] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rules.collisionsEnabled}
                    onChange={(e) => onUpdateRules({ collisionsEnabled: e.target.checked })}
                    className="accent-[#F59E0B]"
                  />
                  <span>Rigid Collisions</span>
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
