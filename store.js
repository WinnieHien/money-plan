/* Saves to this browser only (localStorage). Nothing is sent anywhere. */
(function (root) {
  'use strict';
  var DATA = 'moneyplan_data_v1', SCEN = 'moneyplan_scenarios_v1';
  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function valid(d) { return d && Array.isArray(d.bills) && Array.isArray(d.deds) && d.pp && d.pp.Winnie && d.pp.Andrew && Array.isArray(d.plan); }

  root.Store = {
    loadData: function () { var d = read(DATA); return valid(d) ? d : null; },
    saveData: function (d) { return write(DATA, d); },
    loadScenarios: function () { var s = read(SCEN); return Array.isArray(s) ? s : []; },
    saveScenarios: function (s) { return write(SCEN, s); },
    valid: valid,
    exportAll: function (data, scenarios) { return JSON.stringify({ app: 'money-plan', version: 1, data: data, scenarios: scenarios }, null, 1); },
    parseBackup: function (text) {
      try { var o = JSON.parse(text); if (o && o.app === 'money-plan' && valid(o.data)) return { data: o.data, scenarios: Array.isArray(o.scenarios) ? o.scenarios : [] }; } catch (e) { /* not a backup */ }
      return null;
    }
  };
})(window);
