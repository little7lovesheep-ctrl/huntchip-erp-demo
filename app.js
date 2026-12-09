(function (global) {
  'use strict';

  var Store = global.ERPStore;
  var Data = global.ERPData;

  var ui = {
    tab: 'workbench', // workbench | partners | orders | warehouse | finance
    sub: {
      partners: 'customers', // customers | vendors
      orders: 'cpo',         // cpo | vpo
      warehouse: 'qc',       // qc | deliver
      finance: 'in'          // in | ex
    },
    roleFilter: 'all',
    searchQuery: '',
    showCompare: true,
    drawer: null             // { mode: 'detail'|'form'|'checklist', type, id, backToDetail }
  };

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtMoney(num, curr) {
    var n = Number(num || 0);
    var prefix = curr === 'RMB' ? '¥' : '$';
    return prefix + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function toast(msg) {
    var container = document.getElementById('toast-container');
    if (!container) return;
    var el = document.createElement('div');
    el.className = 'toast-msg';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2500);
  }

  function markDone(stepKey, hint) {
    Store.markStep(stepKey);
    if (hint) toast(hint);
  }

  function badgeHtml(status) {
    // 极克制扁平状态分类：pending(蓝底点) | done(白底灰框✓) | warn(红字框) | neutral(灰底)
    var map = {
      Draft: ['草稿 Draft', 'neutral'],
      Open: ['待提交/开立', 'pending'],
      AwaitApv: ['待审核', 'pending'],
      Approved: ['已审批', 'pending'],
      Active: ['✓ 已生效', 'done'],
      Escalated: ['✓ 已升级生效', 'done'],
      PendingQC: ['待 QC 质检', 'pending'],
      Stocked: ['✓ 已质检入库', 'done'],
      PendingPack: ['待打包', 'pending'],
      AwaitSalesPreview: ['待销售预览', 'pending'],
      ReadyToShip: ['待正式出库', 'pending'],
      Shipped: ['✓ 已出库发货', 'done'],
      AwaitPrepay: ['待付预付款', 'pending'],
      Prepaid: ['已预付·待尾款', 'neutral'],
      AwaitRec: ['待收款核销', 'pending'],
      Paid: ['已付款·待发票', 'neutral'],
      Settled: ['✓ 已结清', 'done'],
      Closed: ['✓ 已闭环关闭', 'done'],
      PendingConvert: ['邮件待转 CPO', 'pending'],
      Converted: ['✓ 已转 CPO·已回写', 'done']
    };
    var item = map[status] || [status, 'neutral'];
    return '<span class="status-badge ' + item[1] + '">' + esc(item[0]) + '</span>';
  }

  function calcCpoTotal(cpo) {
    return (cpo.items || []).reduce(function (sum, it) {
      return sum + Number(it.qty || 0) * Number(it.up || 0);
    }, 0);
  }

  function calcVpoTotal(vpo) {
    return (vpo.items || []).reduce(function (sum, it) {
      return sum + Number(it.qty || 0) * Number(it.up || 0);
    }, 0);
  }

  function getChecklistStats() {
    var completed = Store.state.completedSteps || {};
    var total = 0;
    var done = 0;
    Data.CHECKLIST_GROUPS.forEach(function (g) {
      g.steps.forEach(function (st) {
        total++;
        if (completed[st.key]) done++;
      });
    });
    return { done: done, total: total };
  }

  function getTodos() {
    var s = Store.state;
    var todos = [];

    (s.mailOrders || []).forEach(function (mo) {
      if (mo.status === 'PendingConvert') {
        var estTotal = (mo.items || []).reduce(function (sum, it) {
          return sum + Number(it.qty || 0) * Number(it.up || 0);
        }, 0);
        todos.push({
          role: 'sales',
          priority: '邮件下单',
          tag: '邮件中心需求',
          id: mo.id,
          title: mo.customerName + ' (' + mo.items.length + ' 项物料)',
          desc: 'PO# ' + mo.cusPO + ' · 预计 ' + fmtMoney(estTotal, mo.curr) + ' · 待核对转入 CPO',
          actionLabel: '核对转 CPO',
          mailOrderId: mo.id
        });
      }
    });

    s.customers.forEach(function (c) {
      if (c.status === 'Draft' || c.status === 'AwaitApv') {
        todos.push({
          role: 'sales',
          priority: c.status === 'AwaitApv' ? '优先审核' : '待完善',
          tag: '客户准入',
          id: c.id,
          title: c.name,
          desc: c.status === 'AwaitApv' ? '等待审核客户档案并生效' : '客户处于草稿状态，待补充联系人并提交审核',
          actionLabel: c.status === 'AwaitApv' ? '去审核' : '去提交',
          detailType: 'customer',
          detailId: c.id
        });
      }
    });

    s.cpos.forEach(function (cpo) {
      if (cpo.status === 'Open' || !cpo.assignedToSales) {
        todos.push({
          role: 'sales',
          priority: '优先处理',
          tag: 'CPO 客户订单',
          id: cpo.id,
          title: cpo.customerName,
          desc: cpo.status === 'Open'
            ? '订单待升级生效（当前 ' + cpo.items.length + ' 条明细）'
            : '已升级，待分配给销售负责人并流转采购',
          actionLabel: cpo.status === 'Open' ? '升级 CPO' : '分配销售',
          detailType: 'cpo',
          detailId: cpo.id
        });
      }
    });

    s.vendors.forEach(function (v) {
      if (v.status !== 'Active' || v.contacts.length === 0 || v.accounts.length === 0) {
        var lacks = [];
        if (v.status !== 'Active') lacks.push('主档审核');
        if (v.contacts.length === 0) lacks.push('联系人');
        if (v.accounts.length === 0) lacks.push('银行账户');
        todos.push({
          role: 'purchasing',
          priority: v.status === 'AwaitApv' ? '优先审核' : '缺准入项',
          tag: '供应商准入',
          id: v.id,
          title: v.name,
          desc: '缺失：' + lacks.join('、'),
          actionLabel: '完善 / 审核',
          detailType: 'vendor',
          detailId: v.id
        });
      }
    });

    s.pendingDemands.forEach(function (dm) {
      todos.push({
        role: 'purchasing',
        priority: '优先分配',
        tag: '待分配 VPO',
        id: dm.cpoId,
        title: dm.mpn + ' × ' + dm.qty,
        desc: '来源 CPO ' + dm.cpoId + ' · 客户卖价 ' + fmtMoney(dm.cpoUp, dm.curr),
        actionLabel: '分配供应商',
        jumpTab: 'orders',
        jumpSub: 'vpo'
      });
    });

    s.vpos.forEach(function (vpo) {
      if (vpo.status !== 'Escalated') {
        todos.push({
          role: 'purchasing',
          priority: vpo.status === 'AwaitApv' ? '优先审批' : '待推进',
          tag: 'VPO 采购单',
          id: vpo.id,
          title: vpo.vendorName,
          desc: vpo.status === 'Draft' ? '待提交采购审批' : (vpo.status === 'AwaitApv' ? '待采购主管审批' : '已审批通过，待升级生效'),
          actionLabel: '去处理',
          detailType: 'vpo',
          detailId: vpo.id
        });
      } else {
        var unIir = vpo.items.filter(function (it) { return !it.iirCreated && it.receivedQty < it.qty; });
        if (unIir.length > 0) {
          todos.push({
            role: 'purchasing',
            priority: '待建预报',
            tag: 'VPO 入库预报',
            id: vpo.id,
            title: vpo.vendorName + ' (' + unIir[0].mpn + ')',
            desc: 'VPO 已升级，有 ' + unIir.length + ' 条明细待创建入库信息(IIR)',
            actionLabel: '创建 IIR',
            detailType: 'vpo',
            detailId: vpo.id
          });
        }
      }
    });

    s.qcInbounds.forEach(function (q) {
      if (q.status === 'PendingQC') {
        todos.push({
          role: 'qc',
          priority: '待质检',
          tag: 'QC 入库质检',
          id: q.id,
          title: q.mpn + ' · ' + q.expectQty + ' pcs',
          desc: '物流单 ' + q.trackNo + ' · 来自 VPO ' + q.vpoId,
          actionLabel: 'QC 入库',
          detailType: 'qc',
          detailId: q.id
        });
      }
    });

    s.deliveries.forEach(function (d) {
      if (d.status !== 'Shipped') {
        var descMap = {
          PendingPack: '货物已备好，待仓库测量装箱打包',
          AwaitSalesPreview: '已打包，待销售预览装箱参数与图片确认通过',
          ReadyToShip: '销售已通过，待录入运单号正式出库'
        };
        todos.push({
          role: d.status === 'AwaitSalesPreview' ? 'sales' : 'qc',
          priority: d.status === 'AwaitSalesPreview' ? '待销售确认' : '待作业',
          tag: '仓储出库',
          id: d.id,
          title: d.mpn + ' → ' + d.customerName,
          desc: descMap[d.status] || '',
          actionLabel: d.status === 'AwaitSalesPreview' ? '预览通过' : (d.status === 'PendingPack' ? '去打包' : '去出库'),
          detailType: 'deliver',
          detailId: d.id
        });
      }
    });

    s.finInList.forEach(function (fi) {
      if (fi.status !== 'Settled') {
        todos.push({
          role: 'finance',
          priority: '待核销',
          tag: '应收账款',
          id: fi.cpoId,
          title: fi.customerName,
          desc: '应收 ' + fmtMoney(fi.totalAmt, fi.curr) + ' · 待收 ' + fmtMoney(Math.max(0, fi.totalAmt - fi.receivedAmt), fi.curr),
          actionLabel: '收款 / 开票',
          detailType: 'finIn',
          detailId: fi.id
        });
      }
    });

    s.finExList.forEach(function (fe) {
      if (fe.status !== 'Closed') {
        todos.push({
          role: 'finance',
          priority: fe.status === 'AwaitPrepay' ? '优先预付' : '待结算',
          tag: '应付账款',
          id: fe.id,
          title: fe.vendorName,
          desc: 'VPO ' + fe.vpoId + ' · 应付 ' + fmtMoney(fe.totalAmt, fe.curr),
          actionLabel: fe.status === 'AwaitPrepay' ? '预付款' : '付款 / 传票',
          detailType: 'finEx',
          detailId: fe.id
        });
      }
    });

    return todos;
  }

  function updateNavCounts() {
    var s = Store.state;
    var todos = getTodos();
    var counts = {
      workbench: todos.length,
      partners: s.customers.filter(function (c) { return c.status !== 'Active'; }).length +
        s.vendors.filter(function (v) { return v.status !== 'Active' || v.contacts.length === 0 || v.accounts.length === 0; }).length,
      orders: (s.mailOrders || []).filter(function (m) { return m.status === 'PendingConvert'; }).length +
        s.pendingDemands.length +
        s.cpos.filter(function (c) { return c.status === 'Open' || !c.assignedToSales; }).length +
        s.vpos.filter(function (v) { return v.status !== 'Escalated'; }).length,
      warehouse: s.qcInbounds.filter(function (q) { return q.status === 'PendingQC'; }).length +
        s.deliveries.filter(function (d) { return d.status !== 'Shipped'; }).length,
      finance: s.finInList.filter(function (x) { return x.status !== 'Settled'; }).length +
        s.finExList.filter(function (x) { return x.status !== 'Closed'; }).length
    };

    Object.keys(counts).forEach(function (k) {
      ['nav-badge-' + k, 'm-badge-' + k].forEach(function (elId) {
        var el = document.getElementById(elId);
        if (!el) return;
        el.textContent = counts[k];
        if (counts[k] > 0) el.classList.remove('zero');
        else el.classList.add('zero');
      });
    });

    var stats = getChecklistStats();
    var progText = stats.done + '/' + stats.total;
    var sProg = document.getElementById('sidebar-progress-text');
    var tProg = document.getElementById('topbar-progress-text');
    if (sProg) sProg.textContent = progText;
    if (tProg) tProg.textContent = progText;
  }

  function renderTopbar() {
    var s = Store.state;
    var titleEl = document.getElementById('topbar-title');
    var tabsEl = document.getElementById('topbar-tabs');
    var searchWrap = document.getElementById('topbar-search-wrap');
    var ctaEl = document.getElementById('topbar-primary-cta');
    var compareEl = document.getElementById('compare-strip');

    var titles = {
      workbench: '工作台待办',
      partners: '客商管理',
      orders: '订单中心',
      warehouse: '仓储物流',
      finance: '财务核算'
    };
    titleEl.textContent = titles[ui.tab];

    var subDefs = {
      partners: [
        { key: 'customers', label: '客户管理', count: s.customers.length },
        { key: 'vendors', label: '供应商管理', count: s.vendors.length }
      ],
      orders: [
        { key: 'mail', label: '邮件下单需求', count: (s.mailOrders || []).filter(function (m) { return m.status === 'PendingConvert'; }).length },
        { key: 'cpo', label: 'CPO 客户订单', count: s.cpos.length },
        { key: 'vpo', label: 'VPO 采购订单', count: s.vpos.length + s.pendingDemands.length }
      ],
      warehouse: [
        { key: 'qc', label: 'QC 入库质检', count: s.qcInbounds.filter(function (q) { return q.status === 'PendingQC'; }).length },
        { key: 'deliver', label: '打包与出库', count: s.deliveries.filter(function (d) { return d.status !== 'Shipped'; }).length }
      ],
      finance: [
        { key: 'in', label: '应收 · 客户', count: s.finInList.length },
        { key: 'ex', label: '应付 · 供应商', count: s.finExList.length }
      ]
    };

    if (subDefs[ui.tab]) {
      tabsEl.classList.remove('hidden');
      tabsEl.innerHTML = subDefs[ui.tab].map(function (sb) {
        var active = ui.sub[ui.tab] === sb.key ? 'active' : '';
        return '<button type="button" class="topbar-tab-btn ' + active + '" data-sub-key="' + sb.key + '">' +
          esc(sb.label) + ' <span class="tab-mini-count">' + sb.count + '</span></button>';
      }).join('');
      tabsEl.querySelectorAll('[data-sub-key]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          ui.sub[ui.tab] = btn.getAttribute('data-sub-key');
          ui.searchQuery = '';
          var input = document.getElementById('global-search-input');
          if (input) input.value = '';
          renderApp();
        });
      });
    } else {
      tabsEl.classList.add('hidden');
      tabsEl.innerHTML = '';
    }

    if (ui.tab === 'partners' || ui.tab === 'orders') {
      searchWrap.classList.remove('hidden');
    } else {
      searchWrap.classList.add('hidden');
    }

    var ctaHtml = '';
    if (ui.tab === 'workbench') {
      ctaHtml = '<button type="button" class="btn btn-primary btn-sm" id="cta-new-cpo">+ 新建 CPO</button>';
    } else if (ui.tab === 'partners') {
      ctaHtml = ui.sub.partners === 'customers'
        ? '<button type="button" class="btn btn-primary btn-sm" id="cta-new-cus">+ 新建客户</button>'
        : '<button type="button" class="btn btn-primary btn-sm" id="cta-new-ven">+ 新建供应商</button>';
    } else if (ui.tab === 'orders') {
      ctaHtml = ui.sub.orders === 'vpo'
        ? '<button type="button" class="btn btn-primary btn-sm" id="cta-new-vpo">+ 新建 VPO</button>'
        : '<button type="button" class="btn btn-primary btn-sm" id="cta-new-cpo">+ 新建 CPO</button>';
    }
    ctaEl.innerHTML = ctaHtml;

    var btnCus = document.getElementById('cta-new-cus');
    if (btnCus) btnCus.addEventListener('click', openCreateCustomerForm);
    var btnVen = document.getElementById('cta-new-ven');
    if (btnVen) btnVen.addEventListener('click', openCreateVendorForm);
    var btnCpo = document.getElementById('cta-new-cpo');
    if (btnCpo) btnCpo.addEventListener('click', function () { openCreateCpoForm(null); });
    var btnVpo = document.getElementById('cta-new-vpo');
    if (btnVpo) btnVpo.addEventListener('click', function () { openCreateVpoForm(null); });

    if (ui.showCompare) {
      compareEl.classList.remove('hidden');
      compareEl.innerHTML = Data.COMPARE_NOTES[ui.tab];
    } else {
      compareEl.classList.add('hidden');
    }
  }

  function renderWorkspaceMain() {
    var main = document.getElementById('workspace-main');
    main.scrollTop = 0;

    if (ui.tab === 'workbench') renderWorkbench(main);
    else if (ui.tab === 'partners') renderPartners(main);
    else if (ui.tab === 'orders') renderOrders(main);
    else if (ui.tab === 'warehouse') renderWarehouse(main);
    else if (ui.tab === 'finance') renderFinance(main);
  }

  /* ==================== 1. 工作台待办 ==================== */
  function renderWorkbench(container) {
    var s = Store.state;
    var todos = getTodos();
    var roles = [
      { id: 'all', label: '全部待办' },
      { id: 'sales', label: '销售' },
      { id: 'purchasing', label: '采购' },
      { id: 'qc', label: '仓储 / QC' },
      { id: 'finance', label: '财务' }
    ];
    var filtered = todos.filter(function (t) {
      return ui.roleFilter === 'all' || t.role === ui.roleFilter;
    });

    var html = '<div class="content-container">';
    html += '<div class="kpi-strip">' +
      '<div class="kpi-box" data-jump-tab="orders" data-jump-sub="vpo"><div class="kpi-title">待分配采购需求</div><div class="kpi-num-row"><span class="kpi-num">' + s.pendingDemands.length + '</span><span class="kpi-link">去分配 →</span></div></div>' +
      '<div class="kpi-box" data-jump-tab="warehouse" data-jump-sub="qc"><div class="kpi-title">待 QC 入库质检</div><div class="kpi-num-row"><span class="kpi-num">' + s.qcInbounds.filter(function (q) { return q.status === 'PendingQC'; }).length + '</span><span class="kpi-link">去质检 →</span></div></div>' +
      '<div class="kpi-box" data-jump-tab="warehouse" data-jump-sub="deliver"><div class="kpi-title">待销售预览打包</div><div class="kpi-num-row"><span class="kpi-num">' + s.deliveries.filter(function (d) { return d.status === 'AwaitSalesPreview'; }).length + '</span><span class="kpi-link">去确认 →</span></div></div>' +
      '<div class="kpi-box" data-jump-tab="finance" data-jump-sub="ex"><div class="kpi-title">当前待办总量</div><div class="kpi-num-row"><span class="kpi-num">' + todos.length + '</span><span class="kpi-link">聚焦处理</span></div></div>' +
    '</div>';

    html += '<div class="filter-bar"><div class="filter-pills">' +
      roles.map(function (r) {
        return '<button type="button" class="filter-pill ' + (ui.roleFilter === r.id ? 'active' : '') + '" data-role="' + r.id + '">' + esc(r.label) + '</button>';
      }).join('') +
    '</div></div>';

    html += '<div class="panel-box">' +
      '<div class="panel-head"><h2>聚焦待办队列</h2><span>共 ' + filtered.length + ' 项待处理</span></div>';

    if (filtered.length === 0) {
      html += '<div class="empty-box">当前视角下待办任务已全部清零。</div></div>';
    } else {
      html += '<div class="desktop-table-wrap"><table class="flat-table">' +
        '<thead><tr>' +
          '<th style="width:17%;">业务类型 / 单号</th>' +
          '<th style="width:24%;">往来对象 / 料号</th>' +
          '<th style="width:33%;">当前待处理事项</th>' +
          '<th style="width:12%;">状态标识</th>' +
          '<th class="th-right" style="width:14%;">操作</th>' +
        '</tr></thead><tbody>' +
        filtered.map(function (t, idx) {
          return '<tr class="row-clickable" data-todo-idx="' + idx + '">' +
            '<td><span class="cell-primary">' + esc(t.tag) + '</span><span class="cell-sub mono">' + esc(t.id) + '</span></td>' +
            '<td><span class="cell-primary">' + esc(t.title) + '</span></td>' +
            '<td><span style="color:var(--ink-secondary);">' + esc(t.desc) + '</span></td>' +
            '<td><span class="status-badge pending">' + esc(t.priority) + '</span></td>' +
            '<td class="td-right"><div class="cell-actions"><button type="button" class="btn btn-primary btn-sm">' + esc(t.actionLabel) + '</button></div></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';

      html += '<div class="mobile-card-list" style="padding:10px;">' +
        filtered.map(function (t, idx) {
          return '<div class="m-card" data-todo-idx="' + idx + '">' +
            '<div class="m-card-top"><div><span class="cell-sub mono">' + esc(t.tag) + ' · ' + esc(t.id) + '</span><span class="cell-primary" style="margin-top:2px;">' + esc(t.title) + '</span></div>' +
            '<span class="status-badge pending">' + esc(t.priority) + '</span></div>' +
            '<div class="m-card-foot"><span class="cell-sub" style="flex:1;">' + esc(t.desc) + '</span>' +
            '<button type="button" class="btn btn-primary btn-sm">' + esc(t.actionLabel) + '</button></div>' +
          '</div>';
        }).join('') +
      '</div></div>';
    }

    html += '</div>';
    container.innerHTML = html;

    container.querySelectorAll('[data-role]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.roleFilter = btn.getAttribute('data-role');
        renderWorkspaceMain();
      });
    });

    container.querySelectorAll('.kpi-box').forEach(function (box) {
      box.addEventListener('click', function () {
        ui.tab = box.getAttribute('data-jump-tab');
        var sb = box.getAttribute('data-jump-sub');
        if (sb) ui.sub[ui.tab] = sb;
        renderApp();
      });
    });

    container.querySelectorAll('[data-todo-idx]').forEach(function (row) {
      row.addEventListener('click', function () {
        var t = filtered[Number(row.getAttribute('data-todo-idx'))];
        if (!t) return;
        if (t.mailOrderId) openMailOrderConvertDrawer(t.mailOrderId);
        else if (t.detailType) openDetailDrawer(t.detailType, t.detailId);
        else if (t.jumpTab) {
          ui.tab = t.jumpTab;
          if (t.jumpSub) ui.sub[t.jumpTab] = t.jumpSub;
          renderApp();
        }
      });
    });
  }

  /* ==================== 2. 客商管理（客户 + 供应商） ==================== */
  function renderPartners(container) {
    var s = Store.state;
    var sub = ui.sub.partners;
    var q = ui.searchQuery.trim().toLowerCase();
    var html = '<div class="content-container">';

    if (sub === 'customers') {
      var list = s.customers.filter(function (c) {
        return !q || c.name.toLowerCase().indexOf(q) !== -1 || c.id.toLowerCase().indexOf(q) !== -1;
      });

      html += '<div class="panel-box"><div class="panel-head"><h2>客户列表（已精简 56 列为 6 列核心视图）</h2><span>共 ' + list.length + ' 家客户</span></div>';
      if (list.length === 0) {
        html += '<div class="empty-box">未找到匹配客户，可点击右上角「+ 新建客户」。</div>';
      } else {
        html += '<div class="desktop-table-wrap"><table class="flat-table"><thead><tr>' +
          '<th style="width:14%;">客户编号</th>' +
          '<th style="width:24%;">客户名称 / 国家</th>' +
          '<th style="width:16%;">币种 / 账期</th>' +
          '<th style="width:15%;">可用额度 / 联系人</th>' +
          '<th style="width:12%;">状态</th>' +
          '<th class="th-right" style="width:19%;">操作</th>' +
        '</tr></thead><tbody>' +
        list.map(function (c) {
          var mainBtn = c.status === 'Draft'
            ? '<button type="button" class="btn btn-primary btn-sm" data-act="submit-cus" data-id="' + esc(c.id) + '">提交审核</button>'
            : (c.status === 'AwaitApv'
              ? '<button type="button" class="btn btn-primary btn-sm" data-act="approve-cus" data-id="' + esc(c.id) + '">审核通过</button>'
              : '<button type="button" class="btn btn-secondary btn-sm" data-act="open-cus" data-id="' + esc(c.id) + '">查看详情</button>');
          return '<tr class="row-clickable" data-open-type="customer" data-open-id="' + esc(c.id) + '">' +
            '<td class="mono">' + esc(c.id) + '</td>' +
            '<td><span class="cell-primary">' + esc(c.name) + '</span><span class="cell-sub">' + esc(c.country) + ' · 销售 ' + esc(c.owner) + '</span></td>' +
            '<td><span class="cell-primary">' + esc(c.curr) + '</span><span class="cell-sub">' + esc(c.payTerm) + '</span></td>' +
            '<td><span class="cell-primary mono">' + fmtMoney(c.creditAvail, c.curr) + '</span><span class="cell-sub">' + c.contacts.length + ' 位联系人</span></td>' +
            '<td>' + badgeHtml(c.status) + '</td>' +
            '<td class="td-right"><div class="cell-actions"><button type="button" class="btn btn-secondary btn-sm" data-act="add-cus-contact" data-id="' + esc(c.id) + '">+ 联系人</button>' + mainBtn + '</div></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';

        html += '<div class="mobile-card-list" style="padding:10px;">' +
          list.map(function (c) {
            var mainBtn = c.status === 'Draft'
              ? '<button type="button" class="btn btn-primary btn-sm" data-act="submit-cus" data-id="' + esc(c.id) + '">提交审核</button>'
              : (c.status === 'AwaitApv'
                ? '<button type="button" class="btn btn-primary btn-sm" data-act="approve-cus" data-id="' + esc(c.id) + '">审核通过</button>'
                : '<button type="button" class="btn btn-secondary btn-sm" data-act="open-cus" data-id="' + esc(c.id) + '">详情</button>');
            return '<div class="m-card" data-open-type="customer" data-open-id="' + esc(c.id) + '">' +
              '<div class="m-card-top"><div><span class="cell-sub mono">' + esc(c.id) + ' · ' + esc(c.country) + '</span><span class="cell-primary">' + esc(c.name) + '</span></div>' + badgeHtml(c.status) + '</div>' +
              '<div class="m-card-grid">' +
                '<div><span class="cell-sub">币种 / 账期</span><span class="cell-primary">' + esc(c.curr) + ' · ' + esc(c.payTerm) + '</span></div>' +
                '<div><span class="cell-sub">可用额度 / 联系人</span><span class="cell-primary mono">' + fmtMoney(c.creditAvail, c.curr) + ' (' + c.contacts.length + ')</span></div>' +
              '</div>' +
              '<div class="m-card-foot"><button type="button" class="btn btn-secondary btn-sm" data-act="add-cus-contact" data-id="' + esc(c.id) + '">+ 联系人</button>' + mainBtn + '</div>' +
            '</div>';
          }).join('') +
        '</div>';
      }
      html += '</div>';
    } else {
      var vList = s.vendors.filter(function (v) {
        return !q || v.name.toLowerCase().indexOf(q) !== -1 || v.id.toLowerCase().indexOf(q) !== -1;
      });

      html += '<div class="panel-box"><div class="panel-head"><h2>供应商列表（准入完整性一目了然）</h2><span>共 ' + vList.length + ' 家供应商</span></div>';
      if (vList.length === 0) {
        html += '<div class="empty-box">未找到匹配供应商，可点击右上角「+ 新建供应商」。</div>';
      } else {
        html += '<div class="desktop-table-wrap"><table class="flat-table"><thead><tr>' +
          '<th style="width:15%;">供应商编号</th>' +
          '<th style="width:22%;">供应商名称</th>' +
          '<th style="width:13%;">币种 / 账期</th>' +
          '<th style="width:19%;">准入检查（联系人/银行）</th>' +
          '<th style="width:11%;">状态</th>' +
          '<th class="th-right" style="width:20%;">操作</th>' +
        '</tr></thead><tbody>' +
        vList.map(function (v) {
          var lackHtml = [];
          if (v.contacts.length === 0) lackHtml.push('<span class="cell-warn">缺联系人</span>');
          if (v.accounts.length === 0) lackHtml.push('<span class="cell-warn">缺银行账户</span>');
          if (lackHtml.length === 0) lackHtml.push('<span class="cell-sub">✓ 联系人(' + v.contacts.length + ') · 银行卡(' + v.accounts.length + ')</span>');

          var mainBtn = v.status === 'Draft'
            ? '<button type="button" class="btn btn-primary btn-sm" data-act="submit-ven" data-id="' + esc(v.id) + '">提交审核</button>'
            : (v.status === 'AwaitApv'
              ? '<button type="button" class="btn btn-primary btn-sm" data-act="approve-ven" data-id="' + esc(v.id) + '">审核通过</button>'
              : '<button type="button" class="btn btn-secondary btn-sm" data-act="open-ven" data-id="' + esc(v.id) + '">管理档案</button>');

          return '<tr class="row-clickable" data-open-type="vendor" data-open-id="' + esc(v.id) + '">' +
            '<td class="mono">' + esc(v.id) + '</td>' +
            '<td><span class="cell-primary">' + esc(v.name) + '</span><span class="cell-sub">' + esc(v.country) + ' · 采购 ' + esc(v.owner) + '</span></td>' +
            '<td><span class="cell-primary">' + esc(v.curr) + '</span><span class="cell-sub">' + esc(v.payTerm) + '</span></td>' +
            '<td>' + lackHtml.join('') + '</td>' +
            '<td>' + badgeHtml(v.status) + '</td>' +
            '<td class="td-right"><div class="cell-actions">' +
              '<button type="button" class="btn btn-secondary btn-sm" data-act="add-ven-contact" data-id="' + esc(v.id) + '">+ 联系人</button>' +
              '<button type="button" class="btn btn-secondary btn-sm" data-act="add-ven-bank" data-id="' + esc(v.id) + '">+ 银行卡</button>' +
              mainBtn +
            '</div></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';

        html += '<div class="mobile-card-list" style="padding:10px;">' +
          vList.map(function (v) {
            var mainBtn = v.status === 'Draft'
              ? '<button type="button" class="btn btn-primary btn-sm" data-act="submit-ven" data-id="' + esc(v.id) + '">提交审核</button>'
              : (v.status === 'AwaitApv'
                ? '<button type="button" class="btn btn-primary btn-sm" data-act="approve-ven" data-id="' + esc(v.id) + '">审核通过</button>'
                : '<button type="button" class="btn btn-secondary btn-sm" data-act="open-ven" data-id="' + esc(v.id) + '">详情</button>');
            return '<div class="m-card" data-open-type="vendor" data-open-id="' + esc(v.id) + '">' +
              '<div class="m-card-top"><div><span class="cell-sub mono">' + esc(v.id) + '</span><span class="cell-primary">' + esc(v.name) + '</span></div>' + badgeHtml(v.status) + '</div>' +
              '<div class="m-card-grid">' +
                '<div><span class="cell-sub">联系人</span><span class="' + (v.contacts.length ? 'cell-primary' : 'cell-warn') + '">' + (v.contacts.length ? v.contacts.length + ' 位' : '缺失(需补充)') + '</span></div>' +
                '<div><span class="cell-sub">银行账户</span><span class="' + (v.accounts.length ? 'cell-primary' : 'cell-warn') + '">' + (v.accounts.length ? v.accounts.length + ' 个' : '缺失(需补充)') + '</span></div>' +
              '</div>' +
              '<div class="m-card-foot"><div style="display:flex;gap:6px;"><button type="button" class="btn btn-secondary btn-sm" data-act="add-ven-contact" data-id="' + esc(v.id) + '">+ 联系人</button><button type="button" class="btn btn-secondary btn-sm" data-act="add-ven-bank" data-id="' + esc(v.id) + '">+ 银行卡</button></div>' + mainBtn + '</div>' +
            '</div>';
          }).join('') +
        '</div>';
      }
      html += '</div>';
    }

    html += '</div>';
    container.innerHTML = html;
    bindListInteractions(container);
  }

  /* ==================== 3. 订单中心（邮件下单需求 + CPO + VPO） ==================== */
  function renderOrders(container) {
    var s = Store.state;
    var sub = ui.sub.orders;
    var q = ui.searchQuery.trim().toLowerCase();
    var html = '<div class="content-container">';

    if (sub === 'mail') {
      var mList = (s.mailOrders || []).filter(function (m) {
        var mpnStr = (m.items || []).map(function (i) { return i.mpn; }).join(' ').toLowerCase();
        return !q || m.id.toLowerCase().indexOf(q) !== -1 || m.customerName.toLowerCase().indexOf(q) !== -1 ||
          m.cusPO.toLowerCase().indexOf(q) !== -1 || mpnStr.indexOf(q) !== -1;
      });

      html += '<div class="panel-box"><div class="panel-head"><h2>邮件中心下单需求队列（支持外链带参直达 & 防重复转单）</h2><span>共 ' + mList.length + ' 条需求</span></div>';
      if (mList.length === 0) {
        html += '<div class="empty-box">暂无匹配的邮件下单需求。</div>';
      } else {
        html += '<div class="desktop-table-wrap"><table class="flat-table"><thead><tr>' +
          '<th style="width:15%;">邮件编号 / 时间</th>' +
          '<th style="width:21%;">邮件主题 / 发件人</th>' +
          '<th style="width:19%;">匹配客户 / PO#</th>' +
          '<th style="width:14%;">料号与预估总额</th>' +
          '<th style="width:14%;">同步状态</th>' +
          '<th class="th-right" style="width:17%;">操作</th>' +
        '</tr></thead><tbody>' +
        mList.map(function (mo) {
          var estTotal = (mo.items || []).reduce(function (sum, it) { return sum + Number(it.qty || 0) * Number(it.up || 0); }, 0);
          var firstMpn = mo.items && mo.items[0] ? mo.items[0].mpn + (mo.items.length > 1 ? ' 等' + mo.items.length + '项' : '') : '—';
          var actionBtns = mo.status === 'PendingConvert'
            ? '<button type="button" class="btn btn-secondary btn-sm" data-act="copy-mail-link" data-id="' + esc(mo.id) + '">外链</button>' +
              '<button type="button" class="btn btn-primary btn-sm" data-act="mail-convert" data-id="' + esc(mo.id) + '">核对转 CPO</button>'
            : '<button type="button" class="btn btn-secondary btn-sm" data-act="open-mail-cpo" data-id="' + esc(mo.convertedCpoId) + '">查看 CPO</button>';
          var syncNote = mo.status === 'Converted'
            ? '<span class="cell-sub mono">CPO ' + esc(mo.convertedCpoId) + '</span>'
            : '<span class="cell-sub">附件 ' + esc(mo.attachment || '无') + '</span>';

          return '<tr class="row-clickable" data-act-row="' + (mo.status === 'PendingConvert' ? 'mail-convert' : 'open-mail-cpo') + '" data-id="' + esc(mo.status === 'PendingConvert' ? mo.id : mo.convertedCpoId) + '">' +
            '<td><span class="cell-primary mono">' + esc(mo.id) + '</span><span class="cell-sub mono">' + esc(mo.receivedAt) + '</span></td>' +
            '<td><span class="cell-primary">' + esc(mo.subject) + '</span><span class="cell-sub">' + esc(mo.senderName) + ' &lt;' + esc(mo.senderEmail) + '&gt;</span></td>' +
            '<td><span class="cell-primary">' + esc(mo.customerName) + '</span><span class="cell-sub mono">PO# ' + esc(mo.cusPO) + '</span></td>' +
            '<td><span class="cell-primary mono">' + esc(firstMpn) + '</span><span class="cell-sub mono">' + fmtMoney(estTotal, mo.curr) + '</span></td>' +
            '<td>' + badgeHtml(mo.status) + syncNote + '</td>' +
            '<td class="td-right"><div class="cell-actions">' + actionBtns + '</div></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';

        html += '<div class="mobile-card-list" style="padding:10px;">' +
          mList.map(function (mo) {
            var estTotal = (mo.items || []).reduce(function (sum, it) { return sum + Number(it.qty || 0) * Number(it.up || 0); }, 0);
            var actionBtns = mo.status === 'PendingConvert'
              ? '<button type="button" class="btn btn-secondary btn-sm" data-act="copy-mail-link" data-id="' + esc(mo.id) + '">外链</button>' +
                '<button type="button" class="btn btn-primary btn-sm" data-act="mail-convert" data-id="' + esc(mo.id) + '">核对转 CPO</button>'
              : '<button type="button" class="btn btn-secondary btn-sm" data-act="open-mail-cpo" data-id="' + esc(mo.convertedCpoId) + '">查看 CPO ' + esc(mo.convertedCpoId) + '</button>';
            return '<div class="m-card" data-act-row="' + (mo.status === 'PendingConvert' ? 'mail-convert' : 'open-mail-cpo') + '" data-id="' + esc(mo.status === 'PendingConvert' ? mo.id : mo.convertedCpoId) + '">' +
              '<div class="m-card-top"><div><span class="cell-sub mono">' + esc(mo.id) + ' · ' + esc(mo.receivedAt) + '</span><span class="cell-primary">' + esc(mo.customerName) + '</span></div>' + badgeHtml(mo.status) + '</div>' +
              '<div class="m-card-grid">' +
                '<div><span class="cell-sub">客户 PO#</span><span class="cell-primary mono">' + esc(mo.cusPO) + '</span></div>' +
                '<div><span class="cell-sub">解析金额 (' + mo.items.length + ' 项)</span><span class="cell-primary mono">' + fmtMoney(estTotal, mo.curr) + '</span></div>' +
              '</div>' +
              '<div class="m-card-foot"><span class="cell-sub">' + esc(mo.senderEmail) + '</span><div style="display:flex;gap:6px;">' + actionBtns + '</div></div>' +
            '</div>';
          }).join('') +
        '</div>';
      }
      html += '</div>';
    } else if (sub === 'cpo') {
      var list = s.cpos.filter(function (c) {
        var mpnStr = c.items.map(function (i) { return i.mpn; }).join(' ').toLowerCase();
        return !q || c.id.toLowerCase().indexOf(q) !== -1 || c.customerName.toLowerCase().indexOf(q) !== -1 || mpnStr.indexOf(q) !== -1;
      });

      html += '<div class="panel-box"><div class="panel-head"><h2>CPO 客户订单（已消除 55 列与重复列名）</h2><span>共 ' + list.length + ' 单</span></div>';
      html += '<div class="desktop-table-wrap"><table class="flat-table"><thead><tr>' +
        '<th style="width:16%;">CPO 单号 / PO#</th>' +
        '<th style="width:22%;">客户名称</th>' +
        '<th style="width:18%;">核心料号 (MPN)</th>' +
        '<th style="width:13%;">订单总额</th>' +
        '<th style="width:13%;">状态 / 销售</th>' +
        '<th class="th-right" style="width:18%;">操作</th>' +
      '</tr></thead><tbody>' +
      list.map(function (cpo) {
        var total = calcCpoTotal(cpo);
        var mpnText = cpo.items.length > 0 ? cpo.items[0].mpn + (cpo.items.length > 1 ? ' 等' + cpo.items.length + '项' : '') : '暂无明细';
        var ctaBtn = cpo.items.length === 0
          ? '<button type="button" class="btn btn-primary btn-sm" data-act="add-cpo-item" data-id="' + esc(cpo.id) + '">+ 添加明细</button>'
          : (cpo.status === 'Open'
            ? '<button type="button" class="btn btn-primary btn-sm" data-act="escalate-cpo" data-id="' + esc(cpo.id) + '">升级 CPO</button>'
            : (!cpo.assignedToSales
              ? '<button type="button" class="btn btn-primary btn-sm" data-act="assign-cpo-sales" data-id="' + esc(cpo.id) + '">分配销售</button>'
              : '<button type="button" class="btn btn-secondary btn-sm" data-act="open-cpo" data-id="' + esc(cpo.id) + '">查看详情</button>'));

        return '<tr class="row-clickable" data-open-type="cpo" data-open-id="' + esc(cpo.id) + '">' +
          '<td><span class="cell-primary mono">' + esc(cpo.id) + '</span><span class="cell-sub mono">' + esc(cpo.cusPO) + '</span></td>' +
          '<td><span class="cell-primary">' + esc(cpo.customerName) + '</span><span class="cell-sub">' + esc(cpo.payTerm) + '</span></td>' +
          '<td><span class="cell-primary mono">' + esc(mpnText) + '</span><span class="cell-sub">已发货 ' + cpo.shippedQtyTotal + ' pcs</span></td>' +
          '<td><span class="cell-primary mono">' + fmtMoney(total, cpo.curr) + '</span><span class="cell-sub">' + esc(cpo.curr) + '</span></td>' +
          '<td>' + badgeHtml(cpo.status) + '<span class="cell-sub">' + (cpo.assignedToSales ? '销售: ' + esc(cpo.salesAssignee) : '未分配销售') + '</span></td>' +
          '<td class="td-right"><div class="cell-actions"><button type="button" class="btn btn-secondary btn-sm" data-act="add-cpo-item" data-id="' + esc(cpo.id) + '">+ Item</button>' + ctaBtn + '</div></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>';

      html += '<div class="mobile-card-list" style="padding:10px;">' +
        list.map(function (cpo) {
          var total = calcCpoTotal(cpo);
          var mpnText = cpo.items.length > 0 ? cpo.items[0].mpn + (cpo.items.length > 1 ? ' 等' + cpo.items.length + '项' : '') : '暂无明细';
          var ctaBtn = cpo.items.length === 0
            ? '<button type="button" class="btn btn-primary btn-sm" data-act="add-cpo-item" data-id="' + esc(cpo.id) + '">+ 添加明细</button>'
            : (cpo.status === 'Open'
              ? '<button type="button" class="btn btn-primary btn-sm" data-act="escalate-cpo" data-id="' + esc(cpo.id) + '">升级 CPO</button>'
              : (!cpo.assignedToSales
                ? '<button type="button" class="btn btn-primary btn-sm" data-act="assign-cpo-sales" data-id="' + esc(cpo.id) + '">分配销售</button>'
                : '<button type="button" class="btn btn-secondary btn-sm" data-act="open-cpo" data-id="' + esc(cpo.id) + '">详情</button>'));
          return '<div class="m-card" data-open-type="cpo" data-open-id="' + esc(cpo.id) + '">' +
            '<div class="m-card-top"><div><span class="cell-sub mono">CPO ' + esc(cpo.id) + '</span><span class="cell-primary">' + esc(cpo.customerName) + '</span></div>' + badgeHtml(cpo.status) + '</div>' +
            '<div class="m-card-grid">' +
              '<div><span class="cell-sub">料号 (MPN)</span><span class="cell-primary mono">' + esc(mpnText) + '</span></div>' +
              '<div><span class="cell-sub">订单总额</span><span class="cell-primary mono">' + fmtMoney(total, cpo.curr) + '</span></div>' +
            '</div>' +
            '<div class="m-card-foot"><button type="button" class="btn btn-secondary btn-sm" data-act="add-cpo-item" data-id="' + esc(cpo.id) + '">+ Item</button>' + ctaBtn + '</div>' +
          '</div>';
        }).join('') +
      '</div></div>';
    } else {
      // VPO 采购视图：1. 待分配采购需求池 2. VPO 列表
      if (s.pendingDemands.length > 0) {
        html += '<div class="panel-box"><div class="panel-head"><h2>待分配采购需求（来自已派发 CPO）</h2><span>' + s.pendingDemands.length + ' 项待选供应商</span></div>' +
          '<div class="desktop-table-wrap"><table class="flat-table"><thead><tr>' +
            '<th style="width:16%;">来源 CPO</th>' +
            '<th style="width:22%;">料号 (MPN) / 原厂</th>' +
            '<th style="width:16%;">批次 / 数量</th>' +
            '<th style="width:16%;">客户卖价参考</th>' +
            '<th style="width:12%;">状态</th>' +
            '<th class="th-right" style="width:18%;">操作</th>' +
          '</tr></thead><tbody>' +
          s.pendingDemands.map(function (dm) {
            return '<tr>' +
              '<td><span class="cell-primary mono">' + esc(dm.cpoId) + '</span><span class="cell-sub">' + esc(dm.customerName) + '</span></td>' +
              '<td><span class="cell-primary mono">' + esc(dm.mpn) + '</span><span class="cell-sub">' + esc(dm.mfg) + ' · ' + esc(dm.coo) + '</span></td>' +
              '<td><span class="cell-primary mono">' + dm.qty + ' pcs</span><span class="cell-sub mono">DC ' + esc(dm.dc) + '</span></td>' +
              '<td class="mono">' + fmtMoney(dm.cpoUp, dm.curr) + '</td>' +
              '<td><span class="status-badge pending">待分配供应商</span></td>' +
              '<td class="td-right"><button type="button" class="btn btn-primary btn-sm" data-act="assign-vpo-vendor" data-id="' + esc(dm.id) + '">分配 VPO 给供应商</button></td>' +
            '</tr>';
          }).join('') +
          '</tbody></table></div>' +
          '<div class="mobile-card-list" style="padding:10px;">' +
          s.pendingDemands.map(function (dm) {
            return '<div class="m-card">' +
              '<div class="m-card-top"><div><span class="cell-sub mono">来源 CPO ' + esc(dm.cpoId) + '</span><span class="cell-primary mono">' + esc(dm.mpn) + ' × ' + dm.qty + '</span></div><span class="status-badge pending">待分配</span></div>' +
              '<div class="m-card-foot"><span class="cell-sub">客户参考价 ' + fmtMoney(dm.cpoUp, dm.curr) + '</span><button type="button" class="btn btn-primary btn-sm" data-act="assign-vpo-vendor" data-id="' + esc(dm.id) + '">分配供应商</button></div>' +
            '</div>';
          }).join('') +
          '</div></div>';
      }

      var vpoList = s.vpos.filter(function (v) {
        var mpnStr = v.items.map(function (i) { return i.mpn; }).join(' ').toLowerCase();
        return !q || v.id.toLowerCase().indexOf(q) !== -1 || v.vendorName.toLowerCase().indexOf(q) !== -1 || mpnStr.indexOf(q) !== -1;
      });

      html += '<div class="panel-box"><div class="panel-head"><h2>VPO 采购订单（已精简 62 列为 6 列）</h2><span>共 ' + vpoList.length + ' 单</span></div>';
      html += '<div class="desktop-table-wrap"><table class="flat-table"><thead><tr>' +
        '<th style="width:15%;">VPO 单号</th>' +
        '<th style="width:22%;">供应商 / 仓库</th>' +
        '<th style="width:19%;">采购料号</th>' +
        '<th style="width:12%;">采购总额</th>' +
        '<th style="width:13%;">状态</th>' +
        '<th class="th-right" style="width:19%;">操作</th>' +
      '</tr></thead><tbody>' +
      vpoList.map(function (vpo) {
        var total = calcVpoTotal(vpo);
        var first = vpo.items[0];
        var mpnText = first ? first.mpn + (vpo.items.length > 1 ? ' 等' + vpo.items.length + '项' : '') : '暂无明细';
        var ctaBtn = '';
        if (vpo.items.length === 0) ctaBtn = '<button type="button" class="btn btn-primary btn-sm" data-act="add-vpo-item" data-id="' + esc(vpo.id) + '">+ 添加明细</button>';
        else if (vpo.status === 'Draft') ctaBtn = '<button type="button" class="btn btn-primary btn-sm" data-act="submit-vpo" data-id="' + esc(vpo.id) + '">提交审批</button>';
        else if (vpo.status === 'AwaitApv') ctaBtn = '<button type="button" class="btn btn-primary btn-sm" data-act="approve-vpo" data-id="' + esc(vpo.id) + '">审批通过</button>';
        else if (vpo.status === 'Approved') ctaBtn = '<button type="button" class="btn btn-primary btn-sm" data-act="escalate-vpo" data-id="' + esc(vpo.id) + '">升级 VPO</button>';
        else ctaBtn = '<button type="button" class="btn btn-secondary btn-sm" data-act="open-vpo" data-id="' + esc(vpo.id) + '">入库预报 / 详情</button>';

        return '<tr class="row-clickable" data-open-type="vpo" data-open-id="' + esc(vpo.id) + '">' +
          '<td class="mono">' + esc(vpo.id) + '</td>' +
          '<td><span class="cell-primary">' + esc(vpo.vendorName) + '</span><span class="cell-sub">' + esc(vpo.wh) + '</span></td>' +
          '<td><span class="cell-primary mono">' + esc(mpnText) + '</span></td>' +
          '<td class="mono">' + fmtMoney(total, vpo.curr) + '</td>' +
          '<td>' + badgeHtml(vpo.status) + '</td>' +
          '<td class="td-right"><div class="cell-actions"><button type="button" class="btn btn-secondary btn-sm" data-act="add-vpo-item" data-id="' + esc(vpo.id) + '">+ Item</button>' + ctaBtn + '</div></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>';

      html += '<div class="mobile-card-list" style="padding:10px;">' +
        vpoList.map(function (vpo) {
          var total = calcVpoTotal(vpo);
          var first = vpo.items[0];
          var mpnText = first ? first.mpn : '暂无明细';
          var ctaBtn = vpo.items.length === 0
            ? '<button type="button" class="btn btn-primary btn-sm" data-act="add-vpo-item" data-id="' + esc(vpo.id) + '">+ 添加明细</button>'
            : (vpo.status === 'Draft' ? '<button type="button" class="btn btn-primary btn-sm" data-act="submit-vpo" data-id="' + esc(vpo.id) + '">提交审批</button>'
              : (vpo.status === 'AwaitApv' ? '<button type="button" class="btn btn-primary btn-sm" data-act="approve-vpo" data-id="' + esc(vpo.id) + '">审批通过</button>'
                : (vpo.status === 'Approved' ? '<button type="button" class="btn btn-primary btn-sm" data-act="escalate-vpo" data-id="' + esc(vpo.id) + '">升级 VPO</button>'
                  : '<button type="button" class="btn btn-secondary btn-sm" data-act="open-vpo" data-id="' + esc(vpo.id) + '">入库预报</button>')));
          return '<div class="m-card" data-open-type="vpo" data-open-id="' + esc(vpo.id) + '">' +
            '<div class="m-card-top"><div><span class="cell-sub mono">VPO ' + esc(vpo.id) + '</span><span class="cell-primary">' + esc(vpo.vendorName) + '</span></div>' + badgeHtml(vpo.status) + '</div>' +
            '<div class="m-card-grid">' +
              '<div><span class="cell-sub">料号</span><span class="cell-primary mono">' + esc(mpnText) + '</span></div>' +
              '<div><span class="cell-sub">采购总额</span><span class="cell-primary mono">' + fmtMoney(total, vpo.curr) + '</span></div>' +
            '</div>' +
            '<div class="m-card-foot"><button type="button" class="btn btn-secondary btn-sm" data-act="add-vpo-item" data-id="' + esc(vpo.id) + '">+ Item</button>' + ctaBtn + '</div>' +
          '</div>';
        }).join('') +
      '</div></div>';
    }

    html += '</div>';
    container.innerHTML = html;
    bindListInteractions(container);
  }

  /* ==================== 4. 仓储 QC 与出库 ==================== */
  function renderWarehouse(container) {
    var s = Store.state;
    var sub = ui.sub.warehouse;
    var html = '<div class="content-container">';

    if (sub === 'qc') {
      html += '<div class="panel-box"><div class="panel-head"><h2>QC 入库质检队列</h2><span>共 ' + s.qcInbounds.length + ' 笔入库预报</span></div>';
      html += '<div class="desktop-table-wrap"><table class="flat-table"><thead><tr>' +
        '<th style="width:16%;">入库单 / VPO</th>' +
        '<th style="width:20%;">料号 (MPN) / 原厂</th>' +
        '<th style="width:20%;">供应商 / 物流单</th>' +
        '<th style="width:14%;">预报 / 良品数</th>' +
        '<th style="width:14%;">状态 / 库位</th>' +
        '<th class="th-right" style="width:16%;">操作</th>' +
      '</tr></thead><tbody>' +
      s.qcInbounds.map(function (q) {
        return '<tr class="row-clickable" data-open-type="qc" data-open-id="' + esc(q.id) + '">' +
          '<td><span class="cell-primary mono">' + esc(q.id) + '</span><span class="cell-sub mono">VPO ' + esc(q.vpoId) + '</span></td>' +
          '<td><span class="cell-primary mono">' + esc(q.mpn) + '</span><span class="cell-sub">' + esc(q.mfg) + ' · DC ' + esc(q.dc) + '</span></td>' +
          '<td><span class="cell-primary">' + esc(q.vendorName) + '</span><span class="cell-sub mono">' + esc(q.trackNo) + '</span></td>' +
          '<td class="mono">' + q.expectQty + ' / ' + q.passQty + ' pcs</td>' +
          '<td>' + badgeHtml(q.status) + '<span class="cell-sub mono">' + (q.loc ? esc(q.loc) : '待上架') + '</span></td>' +
          '<td class="td-right">' + (q.status === 'PendingQC'
            ? '<button type="button" class="btn btn-primary btn-sm" data-act="do-qc" data-id="' + esc(q.id) + '">QC 质检入库</button>'
            : '<button type="button" class="btn btn-secondary btn-sm" data-act="open-qc" data-id="' + esc(q.id) + '">查看详情</button>') + '</td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>';

      html += '<div class="mobile-card-list" style="padding:10px;">' +
        s.qcInbounds.map(function (q) {
          return '<div class="m-card" data-open-type="qc" data-open-id="' + esc(q.id) + '">' +
            '<div class="m-card-top"><div><span class="cell-sub mono">' + esc(q.id) + ' · VPO ' + esc(q.vpoId) + '</span><span class="cell-primary mono">' + esc(q.mpn) + '</span></div>' + badgeHtml(q.status) + '</div>' +
            '<div class="m-card-grid">' +
              '<div><span class="cell-sub">预报 / 良品</span><span class="cell-primary mono">' + q.expectQty + ' / ' + q.passQty + '</span></div>' +
              '<div><span class="cell-sub">库位</span><span class="cell-primary mono">' + (q.loc || '待分配') + '</span></div>' +
            '</div>' +
            '<div class="m-card-foot"><span class="cell-sub mono">运单 ' + esc(q.trackNo) + '</span>' +
              (q.status === 'PendingQC' ? '<button type="button" class="btn btn-primary btn-sm" data-act="do-qc" data-id="' + esc(q.id) + '">QC 质检入库</button>' : '') +
            '</div>' +
          '</div>';
        }).join('') +
      '</div></div>';
    } else {
      html += '<div class="panel-box"><div class="panel-head"><h2>出库打包、销售预览确认与发货</h2><span>共 ' + s.deliveries.length + ' 笔出库单</span></div>';
      html += '<div class="desktop-table-wrap"><table class="flat-table"><thead><tr>' +
        '<th style="width:15%;">出库单 / CPO</th>' +
        '<th style="width:20%;">客户 / 料号</th>' +
        '<th style="width:17%;">包装箱规</th>' +
        '<th style="width:15%;">销售复核 / 运单</th>' +
        '<th style="width:14%;">当前阶段</th>' +
        '<th class="th-right" style="width:19%;">操作</th>' +
      '</tr></thead><tbody>' +
      s.deliveries.map(function (d) {
        var btn = '';
        if (d.status === 'PendingPack') btn = '<button type="button" class="btn btn-primary btn-sm" data-act="do-pack" data-id="' + esc(d.id) + '">去打包</button>';
        else if (d.status === 'AwaitSalesPreview') btn = '<button type="button" class="btn btn-primary btn-sm" data-act="sales-preview" data-id="' + esc(d.id) + '">销售预览通过</button>';
        else if (d.status === 'ReadyToShip') btn = '<button type="button" class="btn btn-primary btn-sm" data-act="do-ship" data-id="' + esc(d.id) + '">正式出库</button>';
        else btn = '<button type="button" class="btn btn-secondary btn-sm" data-act="open-del" data-id="' + esc(d.id) + '">查看详情</button>';

        return '<tr class="row-clickable" data-open-type="deliver" data-open-id="' + esc(d.id) + '">' +
          '<td><span class="cell-primary mono">' + esc(d.id) + '</span><span class="cell-sub mono">CPO ' + esc(d.cpoId) + '</span></td>' +
          '<td><span class="cell-primary">' + esc(d.customerName) + '</span><span class="cell-sub mono">' + esc(d.mpn) + ' × ' + d.qty + '</span></td>' +
          '<td><span class="cell-primary mono">' + (d.cartons ? d.cartons + ' 箱 · ' + d.gw + ' KG' : '待测量打包') + '</span><span class="cell-sub mono">' + (d.dim ? esc(d.dim) + ' cm' : '库位 ' + esc(d.wh)) + '</span></td>' +
          '<td><span class="cell-primary">' + (d.salesApprovedBy ? esc(d.salesApprovedBy) + ' 已确认' : '未确认') + '</span><span class="cell-sub mono">' + (d.trackNo || '未出库') + '</span></td>' +
          '<td>' + badgeHtml(d.status) + '</td>' +
          '<td class="td-right">' + btn + '</td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>';

      html += '<div class="mobile-card-list" style="padding:10px;">' +
        s.deliveries.map(function (d) {
          var btn = '';
          if (d.status === 'PendingPack') btn = '<button type="button" class="btn btn-primary btn-sm" data-act="do-pack" data-id="' + esc(d.id) + '">去打包</button>';
          else if (d.status === 'AwaitSalesPreview') btn = '<button type="button" class="btn btn-primary btn-sm" data-act="sales-preview" data-id="' + esc(d.id) + '">销售预览通过</button>';
          else if (d.status === 'ReadyToShip') btn = '<button type="button" class="btn btn-primary btn-sm" data-act="do-ship" data-id="' + esc(d.id) + '">正式出库</button>';
          else btn = '<button type="button" class="btn btn-secondary btn-sm" data-act="open-del" data-id="' + esc(d.id) + '">详情</button>';

          return '<div class="m-card" data-open-type="deliver" data-open-id="' + esc(d.id) + '">' +
            '<div class="m-card-top"><div><span class="cell-sub mono">' + esc(d.id) + ' · CPO ' + esc(d.cpoId) + '</span><span class="cell-primary mono">' + esc(d.mpn) + ' × ' + d.qty + '</span></div>' + badgeHtml(d.status) + '</div>' +
            '<div class="m-card-grid">' +
              '<div><span class="cell-sub">客户</span><span class="cell-primary">' + esc(d.customerName) + '</span></div>' +
              '<div><span class="cell-sub">箱数 / 毛重</span><span class="cell-primary mono">' + (d.cartons ? d.cartons + '箱 / ' + d.gw + 'KG' : '待打包') + '</span></div>' +
            '</div>' +
            '<div class="m-card-foot"><span class="cell-sub">' + (d.salesApprovedBy ? '销售已确认' : '待销售确认') + '</span>' + btn + '</div>' +
          '</div>';
        }).join('') +
      '</div></div>';
    }

    html += '</div>';
    container.innerHTML = html;
    bindListInteractions(container);
  }

  /* ==================== 5. 财务核算（独立金额列，绝无截断） ==================== */
  function renderFinance(container) {
    var s = Store.state;
    var sub = ui.sub.finance;
    var html = '<div class="content-container">';

    html += '<div class="filter-bar">' +
      '<div class="rate-note">当前结算汇率：<strong>1 USD = ' + s.exchangeRate.usdToRmb + ' RMB</strong> · 1 RMB = ' + s.exchangeRate.rmbToUsd + ' USD</div>' +
    '</div>';

    if (sub === 'in') {
      html += '<div class="panel-box"><div class="panel-head"><h2>应收 · 客户预收、收款与开票台账</h2><span>共 ' + s.finInList.length + ' 笔</span></div>';
      html += '<div class="desktop-table-wrap"><table class="flat-table"><thead><tr>' +
        '<th style="width:16%;">单号 / CPO</th>' +
        '<th style="width:20%;">客户名称</th>' +
        '<th style="width:12%;">合同总额</th>' +
        '<th style="width:12%;">已收（含预收）</th>' +
        '<th style="width:12%;">待收余额</th>' +
        '<th style="width:11%;">发票 / 状态</th>' +
        '<th class="th-right" style="width:17%;">操作</th>' +
      '</tr></thead><tbody>' +
      s.finInList.map(function (fi) {
        var unrec = Math.max(0, fi.totalAmt - fi.receivedAmt);
        return '<tr class="row-clickable" data-open-type="finIn" data-open-id="' + esc(fi.id) + '">' +
          '<td><span class="cell-primary mono">' + esc(fi.id) + '</span><span class="cell-sub mono">CPO ' + esc(fi.cpoId) + '</span></td>' +
          '<td><span class="cell-primary">' + esc(fi.customerName) + '</span><span class="cell-sub">' + fi.records.length + ' 笔水单</span></td>' +
          '<td class="mono">' + fmtMoney(fi.totalAmt, fi.curr) + '</td>' +
          '<td><span class="cell-primary mono">' + fmtMoney(fi.receivedAmt, fi.curr) + '</span><span class="cell-sub mono">预收 ' + fmtMoney(fi.prepayAmt, fi.curr) + '</span></td>' +
          '<td class="mono" style="font-weight:600;">' + fmtMoney(unrec, fi.curr) + '</td>' +
          '<td>' + badgeHtml(fi.status) + '<span class="cell-sub mono">' + (fi.invoiceNo ? esc(fi.invoiceNo) : '未开票') + '</span></td>' +
          '<td class="td-right"><div class="cell-actions">' +
            '<button type="button" class="btn btn-secondary btn-sm" data-act="fin-in-prepay" data-id="' + esc(fi.id) + '">预收</button>' +
            '<button type="button" class="btn btn-primary btn-sm" data-act="fin-in-rec" data-id="' + esc(fi.id) + '">收款</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" data-act="fin-in-inv" data-id="' + esc(fi.id) + '">开票</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>';

      html += '<div class="mobile-card-list" style="padding:10px;">' +
        s.finInList.map(function (fi) {
          var unrec = Math.max(0, fi.totalAmt - fi.receivedAmt);
          return '<div class="m-card" data-open-type="finIn" data-open-id="' + esc(fi.id) + '">' +
            '<div class="m-card-top"><div><span class="cell-sub mono">' + esc(fi.id) + ' · CPO ' + esc(fi.cpoId) + '</span><span class="cell-primary">' + esc(fi.customerName) + '</span></div>' + badgeHtml(fi.status) + '</div>' +
            '<div class="m-card-grid">' +
              '<div><span class="cell-sub">合同总额</span><span class="cell-primary mono">' + fmtMoney(fi.totalAmt, fi.curr) + '</span></div>' +
              '<div><span class="cell-sub">已收款</span><span class="cell-primary mono">' + fmtMoney(fi.receivedAmt, fi.curr) + '</span></div>' +
              '<div><span class="cell-sub">待收余额</span><span class="cell-primary mono">' + fmtMoney(unrec, fi.curr) + '</span></div>' +
              '<div><span class="cell-sub">应收发票</span><span class="cell-primary mono">' + (fi.invoiceNo || '未开票') + '</span></div>' +
            '</div>' +
            '<div class="m-card-foot">' +
              '<div style="display:flex;gap:6px;"><button type="button" class="btn btn-secondary btn-sm" data-act="fin-in-prepay" data-id="' + esc(fi.id) + '">预收款</button><button type="button" class="btn btn-primary btn-sm" data-act="fin-in-rec" data-id="' + esc(fi.id) + '">收款</button></div>' +
              '<button type="button" class="btn btn-secondary btn-sm" data-act="fin-in-inv" data-id="' + esc(fi.id) + '">开发票</button>' +
            '</div>' +
          '</div>';
        }).join('') +
      '</div></div>';
    } else {
      html += '<div class="panel-box"><div class="panel-head"><h2>应付 · 供应商预付、付款与发票台账</h2><span>共 ' + s.finExList.length + ' 笔</span></div>';
      html += '<div class="desktop-table-wrap"><table class="flat-table"><thead><tr>' +
        '<th style="width:15%;">单号 / VPO</th>' +
        '<th style="width:22%;">供应商与收款银行账号</th>' +
        '<th style="width:11%;">应付总额</th>' +
        '<th style="width:11%;">已付金额</th>' +
        '<th style="width:12%;">状态 / 发票</th>' +
        '<th class="th-right" style="width:29%;">操作</th>' +
      '</tr></thead><tbody>' +
      s.finExList.map(function (fe) {
        var ven = s.vendors.find(function (v) { return v.id === fe.vendorId; });
        var acc = ven && ven.accounts[0];
        var bankLine = acc
          ? '<span class="cell-sub mono">' + esc(acc.bankName) + ' · ' + esc(acc.acctNo) + '</span>'
          : '<span class="cell-warn">未建银行账户</span>';

        return '<tr class="row-clickable" data-open-type="finEx" data-open-id="' + esc(fe.id) + '">' +
          '<td><span class="cell-primary mono">' + esc(fe.id) + '</span><span class="cell-sub mono">VPO ' + esc(fe.vpoId) + '</span></td>' +
          '<td><span class="cell-primary">' + esc(fe.vendorName) + '</span>' + bankLine + '</td>' +
          '<td class="mono">' + fmtMoney(fe.totalAmt, fe.curr) + '</td>' +
          '<td><span class="cell-primary mono">' + fmtMoney(fe.paidAmt, fe.curr) + '</span><span class="cell-sub mono">预付 ' + fmtMoney(fe.prepayAmt, fe.curr) + '</span></td>' +
          '<td>' + badgeHtml(fe.status) + '<span class="cell-sub">' + (fe.invoiceFile ? '✓ 已传发票' : '未传发票') + '</span></td>' +
          '<td class="td-right"><div class="cell-actions">' +
            '<button type="button" class="btn btn-secondary btn-sm" data-act="fin-ex-prepay" data-id="' + esc(fe.id) + '">预付款</button>' +
            '<button type="button" class="btn btn-primary btn-sm" data-act="fin-ex-pay" data-id="' + esc(fe.id) + '">付款</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" data-act="fin-ex-inv" data-id="' + esc(fe.id) + '">上传发票</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>';

      html += '<div class="mobile-card-list" style="padding:10px;">' +
        s.finExList.map(function (fe) {
          var ven = s.vendors.find(function (v) { return v.id === fe.vendorId; });
          var acc = ven && ven.accounts[0];
          return '<div class="m-card" data-open-type="finEx" data-open-id="' + esc(fe.id) + '">' +
            '<div class="m-card-top"><div><span class="cell-sub mono">' + esc(fe.id) + ' · VPO ' + esc(fe.vpoId) + '</span><span class="cell-primary">' + esc(fe.vendorName) + '</span></div>' + badgeHtml(fe.status) + '</div>' +
            '<div class="m-card-grid">' +
              '<div><span class="cell-sub">应付总额</span><span class="cell-primary mono">' + fmtMoney(fe.totalAmt, fe.curr) + '</span></div>' +
              '<div><span class="cell-sub">已付金额</span><span class="cell-primary mono">' + fmtMoney(fe.paidAmt, fe.curr) + '</span></div>' +
              '<div style="grid-column:1/-1;"><span class="cell-sub">收款银行账号</span><span class="' + (acc ? 'cell-primary mono' : 'cell-warn') + '">' + (acc ? esc(acc.bankName + ' · ' + acc.acctNo) : '未建银行账户（请先去供应商添加）') + '</span></div>' +
            '</div>' +
            '<div class="m-card-foot">' +
              '<div style="display:flex;gap:6px;"><button type="button" class="btn btn-secondary btn-sm" data-act="fin-ex-prepay" data-id="' + esc(fe.id) + '">预付款</button><button type="button" class="btn btn-primary btn-sm" data-act="fin-ex-pay" data-id="' + esc(fe.id) + '">付款</button></div>' +
              '<button type="button" class="btn btn-secondary btn-sm" data-act="fin-ex-inv" data-id="' + esc(fe.id) + '">上传发票</button>' +
            '</div>' +
          '</div>';
        }).join('') +
      '</div></div>';
    }

    html += '</div>';
    container.innerHTML = html;
    bindListInteractions(container);
  }

  function bindListInteractions(container) {
    container.querySelectorAll('[data-open-type]').forEach(function (row) {
      row.addEventListener('click', function (e) {
        if (e.target.closest('button')) return;
        openDetailDrawer(row.getAttribute('data-open-type'), row.getAttribute('data-open-id'));
      });
    });

    container.querySelectorAll('[data-act-row]').forEach(function (row) {
      row.addEventListener('click', function (e) {
        if (e.target.closest('button')) return;
        var act = row.getAttribute('data-act-row');
        var id = row.getAttribute('data-id');
        if (act === 'mail-convert') openMailOrderConvertDrawer(id);
        else if (act === 'open-mail-cpo') openDetailDrawer('cpo', id);
      });
    });

    container.querySelectorAll('[data-act]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var act = btn.getAttribute('data-act');
        var id = btn.getAttribute('data-id');
        if (act === 'mail-convert') openMailOrderConvertDrawer(id);
        else if (act === 'open-mail-cpo') openDetailDrawer('cpo', id);
        else if (act === 'copy-mail-link') copyMailOrderLink(id);
        else if (act === 'submit-cus') submitCustomer(id);
        else if (act === 'approve-cus') approveCustomer(id);
        else if (act === 'open-cus') openDetailDrawer('customer', id);
        else if (act === 'add-cus-contact') openAddCustomerContactForm(id, null);
        else if (act === 'submit-ven') submitVendor(id);
        else if (act === 'approve-ven') approveVendor(id);
        else if (act === 'open-ven') openDetailDrawer('vendor', id);
        else if (act === 'add-ven-contact') openAddVendorContactForm(id, null);
        else if (act === 'add-ven-bank') openAddVendorBankForm(id, null);
        else if (act === 'add-cpo-item') openAddCpoItemForm(id, null);
        else if (act === 'escalate-cpo') escalateCpo(id);
        else if (act === 'assign-cpo-sales') openAssignCpoSalesForm(id, null);
        else if (act === 'open-cpo') openDetailDrawer('cpo', id);
        else if (act === 'assign-vpo-vendor') openAssignVendorForm(id);
        else if (act === 'add-vpo-item') openAddVpoItemForm(id, null);
        else if (act === 'submit-vpo') submitVpo(id);
        else if (act === 'approve-vpo') approveVpo(id);
        else if (act === 'escalate-vpo') escalateVpo(id);
        else if (act === 'open-vpo') openDetailDrawer('vpo', id);
        else if (act === 'do-qc') openQcInboundForm(id, null);
        else if (act === 'open-qc') openDetailDrawer('qc', id);
        else if (act === 'do-pack') openPackForm(id, null);
        else if (act === 'sales-preview') openDetailDrawer('deliver', id);
        else if (act === 'do-ship') openShipForm(id, null);
        else if (act === 'open-del') openDetailDrawer('deliver', id);
        else if (act === 'fin-in-prepay') openFinInPayForm(id, 'prepay', null);
        else if (act === 'fin-in-rec') openFinInPayForm(id, 'rec', null);
        else if (act === 'fin-in-inv') openFinInInvForm(id, null);
        else if (act === 'fin-ex-prepay') openFinExPayForm(id, 'prepay', null);
        else if (act === 'fin-ex-pay') openFinExPayForm(id, 'pay', null);
        else if (act === 'fin-ex-inv') openFinExInvForm(id, null);
      });
    });
  }

  /* ==================== 单层右侧抽屉控制系统 ==================== */
  function showDrawerShell(title, subtitle, bodyHtml, footerHtml, backTarget) {
    var backdrop = document.getElementById('drawer-backdrop');
    var backBtn = document.getElementById('drawer-back-btn');
    var footerEl = document.getElementById('drawer-footer');

    document.getElementById('drawer-title').textContent = title;
    document.getElementById('drawer-subtitle').textContent = subtitle || '';
    document.getElementById('drawer-body').innerHTML = bodyHtml;
    document.getElementById('drawer-body').scrollTop = 0;

    if (backTarget) {
      backBtn.classList.remove('hidden');
      backBtn.onclick = function () {
        openDetailDrawer(backTarget.type, backTarget.id);
      };
    } else {
      backBtn.classList.add('hidden');
      backBtn.onclick = null;
    }

    if (footerHtml) {
      footerEl.classList.remove('hidden');
      footerEl.innerHTML = footerHtml;
    } else {
      footerEl.classList.add('hidden');
      footerEl.innerHTML = '';
    }

    backdrop.classList.remove('hidden');
    backdrop.setAttribute('aria-hidden', 'false');
  }

  function closeDrawer() {
    ui.drawer = null;
    var backdrop = document.getElementById('drawer-backdrop');
    backdrop.classList.add('hidden');
    backdrop.setAttribute('aria-hidden', 'true');
  }

  function buildStepper(steps, currentIdx) {
    return '<div class="stepper-box"><div class="stepper-track">' +
      steps.map(function (label, idx) {
        var cls = idx < currentIdx ? 'done' : (idx === currentIdx ? 'current' : '');
        return '<div class="step-node ' + cls + '"><span class="step-dot">' + (idx < currentIdx ? '✓' : (idx + 1)) + '</span><span class="step-text">' + esc(label) + '</span></div>';
      }).join('') +
    '</div></div>';
  }

  function openDetailDrawer(type, id) {
    ui.drawer = { mode: 'detail', type: type, id: id };
    var s = Store.state;

    if (type === 'customer') {
      var cus = s.customers.find(function (x) { return x.id === id; });
      if (!cus) return closeDrawer();
      var cStep = cus.status === 'Draft' ? (cus.contacts.length > 0 ? 2 : 1) : (cus.status === 'AwaitApv' ? 2 : 3);
      var html = buildStepper(['创建客户', '联系人', '提交审核', '审核生效'], cStep);
      html += '<div class="detail-section"><div class="detail-section-head"><h3>核心商务档案</h3>' + badgeHtml(cus.status) + '</div>' +
        '<div class="kv-grid">' +
          '<div class="kv-cell"><span class="k">国家 / 地区</span><span class="v">' + esc(cus.country) + '</span></div>' +
          '<div class="kv-cell"><span class="k">结算币种 / 账期</span><span class="v">' + esc(cus.curr) + ' · ' + esc(cus.payTerm) + '</span></div>' +
          '<div class="kv-cell"><span class="k">信用额度</span><span class="v mono">' + fmtMoney(cus.creditLimit, cus.curr) + '</span></div>' +
          '<div class="kv-cell"><span class="k">销售归属</span><span class="v">' + esc(cus.owner) + '</span></div>' +
          '<div class="kv-cell full"><span class="k">公司地址</span><span class="v">' + esc(cus.addr) + '</span></div>' +
        '</div></div>';
      html += '<div class="detail-section"><div class="detail-section-head"><h3>客户联系人 (' + cus.contacts.length + ')</h3><button type="button" class="btn btn-secondary btn-sm" id="d-add-cus-ct">+ 添加联系人</button></div>' +
        (cus.contacts.length === 0 ? '<p class="cell-warn">暂无联系人，提交审核前至少需补充 1 位</p>' :
          cus.contacts.map(function (ct) {
            return '<div class="sub-row"><div class="kv-grid"><div class="kv-cell"><span class="k">姓名 / 职位</span><span class="v">' + esc(ct.name) + ' · ' + esc(ct.title) + '</span></div>' +
              '<div class="kv-cell"><span class="k">电话 / 邮箱</span><span class="v">' + esc(ct.phone) + ' · ' + esc(ct.email) + '</span></div></div></div>';
          }).join('')) + '</div>';

      var foot = cus.status === 'Draft'
        ? '<button type="button" class="btn btn-primary btn-block" id="d-cus-submit">提交客户审核</button>'
        : (cus.status === 'AwaitApv'
          ? '<button type="button" class="btn btn-danger-outline" id="d-cus-reject">驳回草稿</button><button type="button" class="btn btn-primary" style="flex:1;" id="d-cus-approve">审核通过并生效</button>'
          : '<button type="button" class="btn btn-primary btn-block" id="d-cus-new-cpo">为该客户新建 CPO 订单</button>');

      showDrawerShell(cus.name, '客户档案 · ' + cus.id, html, foot, null);
      document.getElementById('d-add-cus-ct').onclick = function () { openAddCustomerContactForm(cus.id, { type: 'customer', id: cus.id }); };
      if (document.getElementById('d-cus-submit')) document.getElementById('d-cus-submit').onclick = function () { submitCustomer(cus.id); };
      if (document.getElementById('d-cus-approve')) document.getElementById('d-cus-approve').onclick = function () { approveCustomer(cus.id); };
      if (document.getElementById('d-cus-reject')) document.getElementById('d-cus-reject').onclick = function () { cus.status = 'Draft'; Store.save(); toast('已驳回至草稿'); renderApp(); openDetailDrawer('customer', cus.id); };
      if (document.getElementById('d-cus-new-cpo')) document.getElementById('d-cus-new-cpo').onclick = function () { openCreateCpoForm(cus.id, { type: 'customer', id: cus.id }); };
    } else if (type === 'vendor') {
      var ven = s.vendors.find(function (x) { return x.id === id; });
      if (!ven) return closeDrawer();
      var vStep = ven.status === 'Draft' ? 0 : (ven.status === 'AwaitApv' ? 1 : (ven.contacts.length > 0 && ven.accounts.length > 0 ? 3 : 2));
      var vHtml = buildStepper(['创建供应商', '审核通过', '联系人/银行卡', '可下 VPO'], vStep);
      vHtml += '<div class="detail-section"><div class="detail-section-head"><h3>准入完整度检查</h3>' + badgeHtml(ven.status) + '</div>' +
        '<div class="readiness-list">' +
          '<span class="status-badge ' + (ven.status === 'Active' ? 'done' : 'warn') + '">' + (ven.status === 'Active' ? '✓ 主档已审核' : '✕ 待主档审核') + '</span>' +
          '<span class="status-badge ' + (ven.contacts.length > 0 ? 'done' : 'warn') + '">' + (ven.contacts.length > 0 ? '✓ 联系人已建' : '✕ 缺联系人(VPO必填)') + '</span>' +
          '<span class="status-badge ' + (ven.accounts.length > 0 ? 'done' : 'warn') + '">' + (ven.accounts.length > 0 ? '✓ 银行账户已建' : '✕ 缺银行账户(付款必填)') + '</span>' +
        '</div>' +
        '<div class="kv-grid"><div class="kv-cell"><span class="k">采购币种 / 账期</span><span class="v">' + esc(ven.curr) + ' · ' + esc(ven.payTerm) + '</span></div>' +
        '<div class="kv-cell"><span class="k">采购负责人</span><span class="v">' + esc(ven.owner) + '</span></div>' +
        '<div class="kv-cell full"><span class="k">办公地址</span><span class="v">' + esc(ven.addr) + '</span></div></div></div>';

      vHtml += '<div class="detail-section"><div class="detail-section-head"><h3>供应商联系人 (' + ven.contacts.length + ')</h3><button type="button" class="btn btn-secondary btn-sm" id="d-add-ven-ct">+ 添加联系人</button></div>' +
        (ven.contacts.length === 0 ? '<p class="cell-warn">尚无联系人，请在当前抽屉点击右上角补充</p>' :
          ven.contacts.map(function (ct) {
            return '<div class="sub-row"><div class="kv-grid"><div class="kv-cell"><span class="k">姓名</span><span class="v">' + esc(ct.name) + ' (' + esc(ct.title) + ')</span></div>' +
              '<div class="kv-cell"><span class="k">电话</span><span class="v">' + esc(ct.phone) + '</span></div></div></div>';
          }).join('')) + '</div>';

      vHtml += '<div class="detail-section"><div class="detail-section-head"><h3>收款银行账户 (' + ven.accounts.length + ')</h3><button type="button" class="btn btn-secondary btn-sm" id="d-add-ven-bk">+ 添加银行账户</button></div>' +
        (ven.accounts.length === 0 ? '<p class="cell-warn">财务付款前必须先建立收款银行账户</p>' :
          ven.accounts.map(function (ac) {
            return '<div class="sub-row"><div class="kv-grid"><div class="kv-cell"><span class="k">开户行 / 币种</span><span class="v">' + esc(ac.bankName) + ' (' + esc(ac.curr) + ')</span></div>' +
              '<div class="kv-cell"><span class="k">账号 / SWIFT</span><span class="v mono">' + esc(ac.acctNo) + ' · ' + esc(ac.swift) + '</span></div></div></div>';
          }).join('')) + '</div>';

      var vFoot = ven.status === 'Draft'
        ? '<button type="button" class="btn btn-primary btn-block" id="d-ven-submit">提交供应商审核</button>'
        : (ven.status === 'AwaitApv'
          ? '<button type="button" class="btn btn-primary btn-block" id="d-ven-approve">审核供应商通过</button>'
          : '<button type="button" class="btn btn-primary btn-block" id="d-ven-new-vpo">为该供应商新建 VPO</button>');

      showDrawerShell(ven.name, '供应商档案 · ' + ven.id, vHtml, vFoot, null);
      document.getElementById('d-add-ven-ct').onclick = function () { openAddVendorContactForm(ven.id, { type: 'vendor', id: ven.id }); };
      document.getElementById('d-add-ven-bk').onclick = function () { openAddVendorBankForm(ven.id, { type: 'vendor', id: ven.id }); };
      if (document.getElementById('d-ven-submit')) document.getElementById('d-ven-submit').onclick = function () { submitVendor(ven.id); };
      if (document.getElementById('d-ven-approve')) document.getElementById('d-ven-approve').onclick = function () { approveVendor(ven.id); };
      if (document.getElementById('d-ven-new-vpo')) document.getElementById('d-ven-new-vpo').onclick = function () { openCreateVpoForm(ven.id, { type: 'vendor', id: ven.id }); };
    } else if (type === 'cpo') {
      var cpo = s.cpos.find(function (x) { return x.id === id; });
      if (!cpo) return closeDrawer();
      var cIdx = cpo.items.length === 0 ? 1 : (cpo.status === 'Open' ? 2 : (!cpo.assignedToSales ? 3 : 4));
      var cHtml = buildStepper(['添加 CPO', '添加 Item', 'CPO 升级', '分配销售'], cIdx);
      cHtml += '<div class="detail-section"><div class="detail-section-head"><h3>订单摘要</h3>' + badgeHtml(cpo.status) + '</div>' +
        '<div class="kv-grid">' +
          '<div class="kv-cell"><span class="k">客户名称</span><span class="v">' + esc(cpo.customerName) + '</span></div>' +
          '<div class="kv-cell"><span class="k">客户 PO#</span><span class="v mono">' + esc(cpo.cusPO) + '</span></div>' +
          '<div class="kv-cell"><span class="k">订单总额</span><span class="v mono">' + fmtMoney(calcCpoTotal(cpo), cpo.curr) + '</span></div>' +
          '<div class="kv-cell"><span class="k">销售归属</span><span class="v">' + (cpo.assignedToSales ? esc(cpo.salesAssignee) + ' (已分配)' : '未分配销售') + '</span></div>' +
          (cpo.sourceMailId ? '<div class="kv-cell full"><span class="k">关联邮件中心需求</span><span class="v mono">' + esc(cpo.sourceMailId) + '（已双向同步状态）</span></div>' : '') +
        '</div></div>';
      cHtml += '<div class="detail-section"><div class="detail-section-head"><h3>CPO Item 明细 (' + cpo.items.length + ')</h3><button type="button" class="btn btn-secondary btn-sm" id="d-add-cpo-it">+ 添加 Item</button></div>' +
        (cpo.items.length === 0 ? '<p class="cell-sub">暂无明细，请点击右上角添加料号</p>' :
          cpo.items.map(function (it) {
            return '<div class="sub-row"><div style="display:flex;justify-content:space-between;margin-bottom:4px;"><strong class="mono">' + esc(it.mpn) + '</strong><strong class="mono">' + fmtMoney(it.qty * it.up, cpo.curr) + '</strong></div>' +
              '<div class="kv-grid"><div class="kv-cell"><span class="k">原厂 / DC / COO</span><span class="v">' + esc(it.mfg) + ' · ' + esc(it.dc) + ' · ' + esc(it.coo) + '</span></div>' +
              '<div class="kv-cell"><span class="k">数量 × 单价</span><span class="v mono">' + it.qty + ' × ' + fmtMoney(it.up, cpo.curr) + '</span></div></div></div>';
          }).join('')) + '</div>';

      var cFoot = cpo.items.length === 0
        ? '<button type="button" class="btn btn-primary btn-block" id="d-cpo-step-it">+ 添加 CPO Item 明细</button>'
        : (cpo.status === 'Open'
          ? '<button type="button" class="btn btn-primary btn-block" id="d-cpo-step-esc">CPO 升级生效 (Escalated)</button>'
          : (!cpo.assignedToSales
            ? '<button type="button" class="btn btn-primary btn-block" id="d-cpo-step-asg">分配 CPO 给销售</button>'
            : '<button type="button" class="btn btn-secondary btn-block" id="d-cpo-go-vpo">查看采购 VPO 分配进度 →</button>'));

      showDrawerShell('CPO ' + cpo.id, cpo.customerName, cHtml, cFoot, null);
      document.getElementById('d-add-cpo-it').onclick = function () { openAddCpoItemForm(cpo.id, { type: 'cpo', id: cpo.id }); };
      if (document.getElementById('d-cpo-step-it')) document.getElementById('d-cpo-step-it').onclick = function () { openAddCpoItemForm(cpo.id, { type: 'cpo', id: cpo.id }); };
      if (document.getElementById('d-cpo-step-esc')) document.getElementById('d-cpo-step-esc').onclick = function () { escalateCpo(cpo.id); };
      if (document.getElementById('d-cpo-step-asg')) document.getElementById('d-cpo-step-asg').onclick = function () { openAssignCpoSalesForm(cpo.id, { type: 'cpo', id: cpo.id }); };
      if (document.getElementById('d-cpo-go-vpo')) document.getElementById('d-cpo-go-vpo').onclick = function () { closeDrawer(); ui.tab = 'orders'; ui.sub.orders = 'vpo'; renderApp(); };
    } else if (type === 'vpo') {
      var vpo = s.vpos.find(function (x) { return x.id === id; });
      if (!vpo) return closeDrawer();
      var vpIdx = vpo.status === 'Draft' ? 1 : (vpo.status === 'AwaitApv' ? 2 : (vpo.status === 'Approved' ? 3 : 4));
      var vpHtml = buildStepper(['建单加明细', '提交审批', '审批通过', '升级生效', '建入库预报'], vpIdx);
      vpHtml += '<div class="detail-section"><div class="detail-section-head"><h3>采购单摘要</h3>' + badgeHtml(vpo.status) + '</div>' +
        '<div class="kv-grid">' +
          '<div class="kv-cell"><span class="k">供应商</span><span class="v">' + esc(vpo.vendorName) + '</span></div>' +
          '<div class="kv-cell"><span class="k">采购总额</span><span class="v mono">' + fmtMoney(calcVpoTotal(vpo), vpo.curr) + '</span></div>' +
          '<div class="kv-cell"><span class="k">收货仓库</span><span class="v">' + esc(vpo.wh) + '</span></div>' +
          '<div class="kv-cell"><span class="k">采购员</span><span class="v">' + esc(vpo.owner) + '</span></div>' +
        '</div></div>';

      vpHtml += '<div class="detail-section"><div class="detail-section-head"><h3>VPO Item 明细 (' + vpo.items.length + ')</h3><button type="button" class="btn btn-secondary btn-sm" id="d-add-vpo-it">+ 添加 Item</button></div>' +
        (vpo.items.length === 0 ? '<p class="cell-sub">暂无明细，请点击右上角添加采购料号</p>' :
          vpo.items.map(function (it) {
            var iirBtn = '';
            if (vpo.status === 'Escalated') {
              iirBtn = it.iirCreated
                ? '<span class="status-badge done">✓ 已建入库预报 · 已收 ' + it.receivedQty + '/' + it.qty + '</span>'
                : '<button type="button" class="btn btn-primary btn-sm" data-create-iir="' + esc(it.id) + '">创建入库信息 (IIR)</button>';
            }
            return '<div class="sub-row"><div style="display:flex;justify-content:space-between;margin-bottom:4px;"><strong class="mono">' + esc(it.mpn) + '</strong><strong class="mono">' + fmtMoney(it.qty * it.up, vpo.curr) + '</strong></div>' +
              '<div class="kv-grid"><div class="kv-cell"><span class="k">原厂 / DC / 数量</span><span class="v mono">' + esc(it.mfg) + ' · ' + esc(it.dc) + ' · ' + it.qty + ' pcs</span></div>' +
              '<div class="kv-cell"><span class="k">采购单价</span><span class="v mono">' + fmtMoney(it.up, vpo.curr) + '</span></div></div>' +
              (iirBtn ? '<div style="margin-top:8px;display:flex;justify-content:flex-end;">' + iirBtn + '</div>' : '') + '</div>';
          }).join('')) + '</div>';

      var vpFoot = vpo.items.length === 0
        ? '<button type="button" class="btn btn-primary btn-block" id="d-vpo-step-it">+ 添加 VPO Item 明细</button>'
        : (vpo.status === 'Draft'
          ? '<button type="button" class="btn btn-primary btn-block" id="d-vpo-step-sub">VPO 提交审批</button>'
          : (vpo.status === 'AwaitApv'
            ? '<button type="button" class="btn btn-danger-outline" id="d-vpo-step-rej">驳回</button><button type="button" class="btn btn-primary" style="flex:1;" id="d-vpo-step-apv">VPO 审批通过</button>'
            : (vpo.status === 'Approved'
              ? '<button type="button" class="btn btn-primary btn-block" id="d-vpo-step-esc">VPO 升级生效</button>'
              : '<button type="button" class="btn btn-secondary btn-block" id="d-vpo-go-qc">前往仓储 QC 查看入库进度 →</button>')));

      showDrawerShell('VPO ' + vpo.id, vpo.vendorName, vpHtml, vpFoot, null);
      document.getElementById('d-add-vpo-it').onclick = function () { openAddVpoItemForm(vpo.id, { type: 'vpo', id: vpo.id }); };
      document.getElementById('drawer-body').querySelectorAll('[data-create-iir]').forEach(function (btn) {
        btn.onclick = function () { openCreateIirForm(vpo.id, btn.getAttribute('data-create-iir'), { type: 'vpo', id: vpo.id }); };
      });
      if (document.getElementById('d-vpo-step-it')) document.getElementById('d-vpo-step-it').onclick = function () { openAddVpoItemForm(vpo.id, { type: 'vpo', id: vpo.id }); };
      if (document.getElementById('d-vpo-step-sub')) document.getElementById('d-vpo-step-sub').onclick = function () { submitVpo(vpo.id); };
      if (document.getElementById('d-vpo-step-rej')) document.getElementById('d-vpo-step-rej').onclick = function () { vpo.status = 'Draft'; Store.save(); toast('已驳回至草稿'); renderApp(); openDetailDrawer('vpo', vpo.id); };
      if (document.getElementById('d-vpo-step-apv')) document.getElementById('d-vpo-step-apv').onclick = function () { approveVpo(vpo.id); };
      if (document.getElementById('d-vpo-step-esc')) document.getElementById('d-vpo-step-esc').onclick = function () { escalateVpo(vpo.id); };
      if (document.getElementById('d-vpo-go-qc')) document.getElementById('d-vpo-go-qc').onclick = function () { closeDrawer(); ui.tab = 'warehouse'; ui.sub.warehouse = 'qc'; renderApp(); };
    } else if (type === 'qc') {
      var q = s.qcInbounds.find(function (x) { return x.id === id; });
      if (!q) return closeDrawer();
      var qHtml = '<div class="detail-section"><div class="detail-section-head"><h3>入库预报信息</h3>' + badgeHtml(q.status) + '</div>' +
        '<div class="kv-grid">' +
          '<div class="kv-cell"><span class="k">关联 VPO</span><span class="v mono">' + esc(q.vpoId) + '</span></div>' +
          '<div class="kv-cell"><span class="k">供应商</span><span class="v">' + esc(q.vendorName) + '</span></div>' +
          '<div class="kv-cell"><span class="k">料号 (MPN)</span><span class="v mono">' + esc(q.mpn) + '</span></div>' +
          '<div class="kv-cell"><span class="k">原厂 / DC / COO</span><span class="v">' + esc(q.mfg) + ' · ' + esc(q.dc) + ' · ' + esc(q.coo) + '</span></div>' +
          '<div class="kv-cell"><span class="k">预报 / 良品数</span><span class="v mono">' + q.expectQty + ' / ' + q.passQty + '</span></div>' +
          '<div class="kv-cell"><span class="k">运单 / 库位</span><span class="v mono">' + esc(q.trackNo) + ' · ' + (q.loc || '待上架') + '</span></div>' +
        '</div></div>';
      var qFoot = q.status === 'PendingQC' ? '<button type="button" class="btn btn-primary btn-block" id="d-qc-go">执行 QC 质检入库</button>' : '';
      showDrawerShell('入库单 ' + q.id, q.mpn, qHtml, qFoot, null);
      if (document.getElementById('d-qc-go')) document.getElementById('d-qc-go').onclick = function () { openQcInboundForm(q.id, { type: 'qc', id: q.id }); };
    } else if (type === 'deliver') {
      var del = s.deliveries.find(function (x) { return x.id === id; });
      if (!del) return closeDrawer();
      var dIdx = del.status === 'PendingPack' ? 0 : (del.status === 'AwaitSalesPreview' ? 1 : (del.status === 'ReadyToShip' ? 2 : 3));
      var dHtml = buildStepper(['出库打包', '销售预览通过', '正式出库', '已完成'], dIdx);
      dHtml += '<div class="detail-section"><div class="detail-section-head"><h3>货物与客户摘要</h3>' + badgeHtml(del.status) + '</div>' +
        '<div class="kv-grid">' +
          '<div class="kv-cell"><span class="k">客户名称</span><span class="v">' + esc(del.customerName) + '</span></div>' +
          '<div class="kv-cell"><span class="k">关联 CPO</span><span class="v mono">' + esc(del.cpoId) + '</span></div>' +
          '<div class="kv-cell"><span class="k">料号 / 数量</span><span class="v mono">' + esc(del.mpn) + ' × ' + del.qty + '</span></div>' +
          '<div class="kv-cell"><span class="k">拣货库位</span><span class="v mono">' + esc(del.wh) + '</span></div>' +
        '</div></div>';

      dHtml += '<div class="detail-section"><div class="detail-section-head"><h3>打包参数与销售预览图</h3></div>' +
        '<div class="kv-grid">' +
          '<div class="kv-cell"><span class="k">总箱数 (CARTONS)</span><span class="v mono">' + (del.cartons || '待打包') + '</span></div>' +
          '<div class="kv-cell"><span class="k">毛重 / 净重 (KG)</span><span class="v mono">' + (del.gw ? del.gw + ' / ' + del.nw : '—') + '</span></div>' +
          '<div class="kv-cell"><span class="k">外箱尺寸 (CM)</span><span class="v mono">' + (del.dim || '—') + '</span></div>' +
          '<div class="kv-cell"><span class="k">销售复核人</span><span class="v">' + (del.salesApprovedBy || '待确认') + '</span></div>' +
          (del.trackNo ? '<div class="kv-cell full"><span class="k">出库运单 / BOOKING#</span><span class="v mono">' + esc(del.trackNo) + ' · ' + esc(del.bookingNo) + '</span></div>' : '') +
        '</div>' +
        (del.photos && del.photos.length ? '<div class="photo-grid">' + del.photos.map(function (p) {
          return '<div class="photo-box"><strong>装箱预览图</strong><span>' + esc(p) + '</span></div>';
        }).join('') + '</div>' : '') +
      '</div>';

      var dFoot = '';
      if (del.status === 'PendingPack') dFoot = '<button type="button" class="btn btn-primary btn-block" id="d-del-pack">去填写箱规打包</button>';
      else if (del.status === 'AwaitSalesPreview') dFoot = '<button type="button" class="btn btn-danger-outline" id="d-del-rej">打回重包</button><button type="button" class="btn btn-primary" style="flex:1;" id="d-del-ok">销售预览无误 · 确认通过</button>';
      else if (del.status === 'ReadyToShip') dFoot = '<button type="button" class="btn btn-primary btn-block" id="d-del-ship">录入运单并正式出库</button>';

      showDrawerShell('出库单 ' + del.id, del.mpn + ' × ' + del.qty, dHtml, dFoot, null);
      if (document.getElementById('d-del-pack')) document.getElementById('d-del-pack').onclick = function () { openPackForm(del.id, { type: 'deliver', id: del.id }); };
      if (document.getElementById('d-del-rej')) document.getElementById('d-del-rej').onclick = function () { del.status = 'PendingPack'; Store.save(); toast('已退回仓库重包'); renderApp(); openDetailDrawer('deliver', del.id); };
      if (document.getElementById('d-del-ok')) document.getElementById('d-del-ok').onclick = function () {
        del.status = 'ReadyToShip';
        del.salesApprovedBy = 'H-ACAN';
        markDone('wh3', '销售已预览打包参数并确认通过！');
        renderApp();
        openDetailDrawer('deliver', del.id);
      };
      if (document.getElementById('d-del-ship')) document.getElementById('d-del-ship').onclick = function () { openShipForm(del.id, { type: 'deliver', id: del.id }); };
    } else if (type === 'finIn') {
      var fi = s.finInList.find(function (x) { return x.id === id; });
      if (!fi) return closeDrawer();
      var fiHtml = '<div class="detail-section"><div class="detail-section-head"><h3>客户应收台账</h3>' + badgeHtml(fi.status) + '</div>' +
        '<div class="kv-grid">' +
          '<div class="kv-cell"><span class="k">合同总额</span><span class="v mono">' + fmtMoney(fi.totalAmt, fi.curr) + '</span></div>' +
          '<div class="kv-cell"><span class="k">累计实收（含预收）</span><span class="v mono">' + fmtMoney(fi.receivedAmt, fi.curr) + '</span></div>' +
          '<div class="kv-cell"><span class="k">预收款</span><span class="v mono">' + fmtMoney(fi.prepayAmt, fi.curr) + '</span></div>' +
          '<div class="kv-cell"><span class="k">应收发票</span><span class="v mono">' + (fi.invoiceNo ? esc(fi.invoiceNo) + ' (' + fmtMoney(fi.invoiceAmt, fi.curr) + ')' : '未开票') + '</span></div>' +
        '</div></div>';
      fiHtml += '<div class="detail-section"><div class="detail-section-head"><h3>收款水单流水 (' + fi.records.length + ')</h3></div>' +
        (fi.records.length === 0 ? '<p class="cell-sub">暂无收款流水</p>' : fi.records.map(function (r) {
          return '<div class="sub-row"><div style="display:flex;justify-content:space-between;"><strong>' + esc(r.type) + '</strong><strong class="mono">' + fmtMoney(r.amt, fi.curr) + '</strong></div>' +
            '<div class="cell-sub">' + esc(r.date) + ' · ' + esc(r.bank) + ' · ' + esc(r.ref) + '</div></div>';
        }).join('')) + '</div>';
      var fiFoot = '<button type="button" class="btn btn-secondary" id="d-fi-pre">预收款</button><button type="button" class="btn btn-primary" style="flex:1;" id="d-fi-rec">登记收款</button><button type="button" class="btn btn-secondary" id="d-fi-inv">开发票</button>';
      showDrawerShell('应收 ' + fi.cpoId, fi.customerName, fiHtml, fiFoot, null);
      document.getElementById('d-fi-pre').onclick = function () { openFinInPayForm(fi.id, 'prepay', { type: 'finIn', id: fi.id }); };
      document.getElementById('d-fi-rec').onclick = function () { openFinInPayForm(fi.id, 'rec', { type: 'finIn', id: fi.id }); };
      document.getElementById('d-fi-inv').onclick = function () { openFinInInvForm(fi.id, { type: 'finIn', id: fi.id }); };
    } else if (type === 'finEx') {
      var fe = s.finExList.find(function (x) { return x.id === id; });
      if (!fe) return closeDrawer();
      var venRef = s.vendors.find(function (v) { return v.id === fe.vendorId; });
      var acc = venRef && venRef.accounts[0];
      var feHtml = '<div class="detail-section"><div class="detail-section-head"><h3>供应商应付台账</h3>' + badgeHtml(fe.status) + '</div>' +
        '<div class="kv-grid">' +
          '<div class="kv-cell"><span class="k">关联 VPO</span><span class="v mono">' + esc(fe.vpoId) + '</span></div>' +
          '<div class="kv-cell"><span class="k">应付总额 / 已付</span><span class="v mono">' + fmtMoney(fe.totalAmt, fe.curr) + ' / ' + fmtMoney(fe.paidAmt, fe.curr) + '</span></div>' +
          '<div class="kv-cell full"><span class="k">供应商收款账户</span><span class="v mono">' + (acc ? esc(acc.acctName + ' | ' + acc.bankName + ' | ' + acc.acctNo + ' | SWIFT ' + acc.swift) : '暂无银行账户，请先去供应商建档') + '</span></div>' +
          '<div class="kv-cell full"><span class="k">供应商发票附件</span><span class="v">' + (fe.invoiceFile ? esc(fe.invoiceNo + ' · ' + fe.invoiceFile) : '未上传') + '</span></div>' +
        '</div></div>';
      feHtml += '<div class="detail-section"><div class="detail-section-head"><h3>付款流水 (' + fe.records.length + ')</h3></div>' +
        (fe.records.length === 0 ? '<p class="cell-sub">暂无付款记录</p>' : fe.records.map(function (r) {
          return '<div class="sub-row"><div style="display:flex;justify-content:space-between;"><strong>' + esc(r.type) + '</strong><strong class="mono">' + fmtMoney(r.amt, fe.curr) + '</strong></div>' +
            '<div class="cell-sub">' + esc(r.date) + ' · ' + esc(r.bank) + ' · ' + esc(r.ref) + '</div></div>';
        }).join('')) + '</div>';
      var feFoot = '<button type="button" class="btn btn-secondary" id="d-fe-pre">预付款</button><button type="button" class="btn btn-primary" style="flex:1;" id="d-fe-pay">付款</button><button type="button" class="btn btn-secondary" id="d-fe-inv">上传发票</button>';
      showDrawerShell('应付 ' + fe.id, fe.vendorName, feHtml, feFoot, null);
      document.getElementById('d-fe-pre').onclick = function () { openFinExPayForm(fe.id, 'prepay', { type: 'finEx', id: fe.id }); };
      document.getElementById('d-fe-pay').onclick = function () { openFinExPayForm(fe.id, 'pay', { type: 'finEx', id: fe.id }); };
      document.getElementById('d-fe-inv').onclick = function () { openFinExInvForm(fe.id, { type: 'finEx', id: fe.id }); };
    }
  }

  function openChecklistDrawer() {
    var stats = getChecklistStats();
    var pct = stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;
    var completed = Store.state.completedSteps || {};

    var html = '<div class="checklist-summary">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>六大业务闭环验收进度</strong><strong class="mono" style="color:var(--brand-primary);">' + stats.done + ' / ' + stats.total + '</strong></div>' +
      '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
      '<p class="cell-sub" style="margin-top:8px;">点击任意节点可直接跳转对应功能模块；在系统内真实操作后节点将自动点亮。</p>' +
    '</div>';

    html += Data.CHECKLIST_GROUPS.map(function (grp) {
      var grpDone = 0;
      var chips = grp.steps.map(function (st) {
        var isDone = !!completed[st.key];
        if (isDone) grpDone++;
        return '<button type="button" class="check-chip ' + (isDone ? 'done' : '') + '" data-j-tab="' + st.tab + '" data-j-sub="' + st.sub + '">' +
          (isDone ? '✓ ' : '○ ') + esc(st.label) + '</button>';
      }).join('');
      return '<div class="check-group"><div class="check-group-title"><span>' + esc(grp.title) + '</span><span class="mono">' + grpDone + '/' + grp.steps.length + '</span></div>' +
        '<div class="check-chips">' + chips + '</div></div>';
    }).join('');

    showDrawerShell('全链路交互验收清单', '覆盖客户、CPO、供应商、VPO、仓储与财务共 30 项节点', html, '', null);
    document.getElementById('drawer-body').querySelectorAll('[data-j-tab]').forEach(function (btn) {
      btn.onclick = function () {
        ui.tab = btn.getAttribute('data-j-tab');
        var sb = btn.getAttribute('data-j-sub');
        if (sb && ui.sub[ui.tab] !== undefined) ui.sub[ui.tab] = sb;
        closeDrawer();
        renderApp();
      };
    });
  }

  /* ==================== 单层抽屉表单动作 ==================== */
  function openCreateCustomerForm() {
    var html = '<div class="form-card"><form id="f-new-cus">' +
      '<div class="form-note">已折叠 40+ 个低频参数，仅保留核心必填字段；提交后直接顺滑进入联系人添加。</div>' +
      '<div class="form-group"><label class="form-label">客户公司名称 <span class="req">*</span></label><input class="form-control" name="name" required placeholder="例如：深圳芯聚微电子有限公司" /></div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">国家 / 地区</label><select class="form-control" name="country"><option value="CN">CN (中国大陆)</option><option value="HK">HK (香港)</option><option value="SG">SG (新加坡)</option><option value="US">US (美国)</option></select></div>' +
        '<div class="form-group"><label class="form-label">结算币种</label><select class="form-control" name="curr"><option value="USD">USD</option><option value="RMB">RMB</option></select></div>' +
      '</div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">付款条件</label><select class="form-control" name="payTerm"><option value="TT IN ADV">TT IN ADV</option><option value="NET 30">NET 30</option><option value="COD">COD</option></select></div>' +
        '<div class="form-group"><label class="form-label">信用额度</label><input class="form-control mono" type="number" name="creditLimit" value="50000" /></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">公司地址</label><input class="form-control" name="addr" placeholder="省市区街道门牌" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">创建客户并去加联系人</button>' +
    '</form></div>';

    showDrawerShell('新建客户', '步骤 1/4：创建客户主档', html, '', null);
    document.getElementById('f-new-cus').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var newId = 'CUS-' + (1001 + Store.state.customers.length);
      var credit = Number(fd.get('creditLimit') || 0);
      Store.state.customers.unshift({
        id: newId, name: fd.get('name').trim(), country: fd.get('country'), curr: fd.get('curr'),
        payTerm: fd.get('payTerm'), creditLimit: credit, creditAvail: credit, owner: 'H-ACAN',
        status: 'Draft', addr: fd.get('addr').trim() || '未填写地址', contacts: []
      });
      markDone('c1', '已创建客户 ' + newId);
      ui.tab = 'partners';
      ui.sub.partners = 'customers';
      renderApp();
      openDetailDrawer('customer', newId);
    };
  }

  function openAddCustomerContactForm(cusId, backTarget) {
    var html = '<div class="form-card"><form id="f-cus-ct">' +
      '<div class="form-group"><label class="form-label">联系人姓名 <span class="req">*</span></label><input class="form-control" name="name" required placeholder="例如：张总监" /></div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">职位</label><input class="form-control" name="title" value="采购经理" /></div>' +
        '<div class="form-group"><label class="form-label">联系电话 <span class="req">*</span></label><input class="form-control" name="phone" required placeholder="138..." /></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">电子邮箱</label><input class="form-control" name="email" placeholder="contact@company.com" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">保存联系人</button>' +
    '</form></div>';
    showDrawerShell('添加客户联系人', '步骤 2/4：客户 ' + cusId, html, '', backTarget);
    document.getElementById('f-cus-ct').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var cus = Store.state.customers.find(function (x) { return x.id === cusId; });
      if (!cus) return;
      cus.contacts.push({ id: 'CC-' + Date.now(), name: fd.get('name').trim(), title: fd.get('title').trim(), phone: fd.get('phone').trim(), email: fd.get('email').trim() || '—' });
      markDone('c2', '已添加客户联系人');
      renderApp();
      openDetailDrawer('customer', cusId);
    };
  }

  function submitCustomer(cusId) {
    var cus = Store.state.customers.find(function (x) { return x.id === cusId; });
    if (!cus) return;
    if (cus.contacts.length === 0) {
      toast('请先补充至少 1 位客户联系人再提交审核');
      openAddCustomerContactForm(cusId, { type: 'customer', id: cusId });
      return;
    }
    cus.status = 'AwaitApv';
    markDone('c3', '客户已提交审核');
    renderApp();
    if (ui.drawer && ui.drawer.type === 'customer') openDetailDrawer('customer', cusId);
  }

  function approveCustomer(cusId) {
    var cus = Store.state.customers.find(function (x) { return x.id === cusId; });
    if (!cus) return;
    cus.status = 'Active';
    markDone('c4', '客户审核通过并生效！');
    renderApp();
    if (ui.drawer && ui.drawer.type === 'customer') openDetailDrawer('customer', cusId);
  }

  function openCreateCpoForm(presetCusId, backTarget) {
    var activeCustomers = Store.state.customers.filter(function (c) { return c.status === 'Active'; });
    if (activeCustomers.length === 0) return toast('请先审核通过至少 1 位客户');
    var opts = activeCustomers.map(function (c) {
      return '<option value="' + esc(c.id) + '" ' + (presetCusId === c.id ? 'selected' : '') + '>' + esc(c.name) + ' (' + esc(c.curr) + ')</option>';
    }).join('');
    var html = '<div class="form-card"><form id="f-new-cpo">' +
      '<div class="form-group"><label class="form-label">选择客户（仅展示已生效客户） <span class="req">*</span></label><select class="form-control" name="customerId">' + opts + '</select></div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">客户 PO# <span class="req">*</span></label><input class="form-control mono" name="cusPO" required value="PO-' + Math.floor(100000 + Math.random() * 900000) + '" /></div>' +
        '<div class="form-group"><label class="form-label">币种</label><select class="form-control" name="curr"><option value="USD">USD</option><option value="RMB">RMB</option></select></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">付款条件</label><select class="form-control" name="payTerm"><option value="NET 30">NET 30</option><option value="TT IN ADV">TT IN ADV</option><option value="COD">COD</option></select></div>' +
      '<button type="submit" class="btn btn-primary btn-block">创建 CPO 并去加明细</button>' +
    '</form></div>';
    showDrawerShell('新建 CPO 客户订单', '步骤 1/4：创建订单主档', html, '', backTarget);
    document.getElementById('f-new-cpo').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var cus = Store.state.customers.find(function (c) { return c.id === fd.get('customerId'); });
      var newId = String(131000000027 + Store.state.cpos.length + 1);
      Store.state.cpos.unshift({
        id: newId, customerId: cus.id, customerName: cus.name, cusPO: fd.get('cusPO').trim(),
        curr: fd.get('curr'), payTerm: fd.get('payTerm'), owner: 'H-ACAN', salesAssignee: '',
        status: 'Open', assignedToSales: false, shippedQtyTotal: 0, createdAt: todayStr(), items: []
      });
      Store.state.finInList.unshift({
        id: 'FIN-IN-' + (301 + Store.state.finInList.length), cpoId: newId, customerId: cus.id,
        customerName: cus.name, curr: fd.get('curr'), totalAmt: 0, prepayAmt: 0, receivedAmt: 0,
        invoiceNo: '', invoiceAmt: 0, status: 'AwaitRec', records: []
      });
      markDone('cpo1', '已创建 CPO ' + newId);
      ui.tab = 'orders';
      ui.sub.orders = 'cpo';
      renderApp();
      openDetailDrawer('cpo', newId);
    };
  }

  function openAddCpoItemForm(cpoId, backTarget) {
    var html = '<div class="form-card"><form id="f-cpo-it">' +
      '<div class="form-group"><label class="form-label">原厂型号 (MPN) <span class="req">*</span></label><input class="form-control mono" name="mpn" required value="STM32H743VIT6" /></div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">原厂 (MFG)</label><input class="form-control" name="mfg" value="ST" /></div>' +
        '<div class="form-group"><label class="form-label">批次 (DC)</label><input class="form-control mono" name="dc" value="2636+" /></div>' +
      '</div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">数量 (Qty) <span class="req">*</span></label><input class="form-control mono" type="number" name="qty" required value="1000" min="1" /></div>' +
        '<div class="form-group"><label class="form-label">客户单价 (UP) <span class="req">*</span></label><input class="form-control mono" type="number" step="0.01" name="up" required value="5.50" /></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">原产地 (COO)</label><input class="form-control" name="coo" value="CN" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">保存明细并重算总额</button>' +
    '</form></div>';
    showDrawerShell('添加 CPO Item', 'CPO ' + cpoId, html, '', backTarget);
    document.getElementById('f-cpo-it').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var cpo = Store.state.cpos.find(function (x) { return x.id === cpoId; });
      if (!cpo) return;
      var item = {
        id: 'CI-' + Date.now(), mpn: fd.get('mpn').trim(), mfg: fd.get('mfg').trim(),
        dc: fd.get('dc').trim(), coo: fd.get('coo').trim(), qty: Number(fd.get('qty')),
        up: Number(fd.get('up')), assignedQty: 0, shippedQty: 0
      };
      cpo.items.push(item);
      var fi = Store.state.finInList.find(function (f) { return f.cpoId === cpo.id; });
      if (fi) fi.totalAmt = calcCpoTotal(cpo);
      if (cpo.assignedToSales) {
        Store.state.pendingDemands.unshift({
          id: 'DM-' + Date.now(), cpoId: cpo.id, cpoItemId: item.id, customerName: cpo.customerName,
          mpn: item.mpn, mfg: item.mfg, dc: item.dc, coo: item.coo, qty: item.qty, cpoUp: item.up, curr: cpo.curr, assignedVendorId: ''
        });
      }
      markDone('cpo2', '已添加 CPO Item：' + item.mpn);
      renderApp();
      openDetailDrawer('cpo', cpoId);
    };
  }

  function escalateCpo(cpoId) {
    var cpo = Store.state.cpos.find(function (x) { return x.id === cpoId; });
    if (!cpo) return;
    if (cpo.items.length === 0) return toast('请先添加 CPO Item 再升级');
    cpo.status = 'Escalated';
    markDone('cpo3', 'CPO 已升级生效');
    renderApp();
    if (ui.drawer && ui.drawer.type === 'cpo') openDetailDrawer('cpo', cpoId);
  }

  function openAssignCpoSalesForm(cpoId, backTarget) {
    var html = '<div class="form-card"><form id="f-asg-sales">' +
      '<div class="form-group"><label class="form-label">选择跟单销售</label><select class="form-control" name="sales"><option value="H-ACAN">H-ACAN（当前账号）</option><option value="HB-LISA">HB-LISA</option><option value="HB-ANGELA">HB-ANGELA</option></select></div>' +
      '<div class="form-note">分配后，未采购明细将自动推送至「订单中心 → VPO 待分配采购需求池」。</div>' +
      '<button type="submit" class="btn btn-primary btn-block">确认分配给销售</button>' +
    '</form></div>';
    showDrawerShell('分配 CPO 给销售', 'CPO ' + cpoId, html, '', backTarget);
    document.getElementById('f-asg-sales').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var cpo = Store.state.cpos.find(function (x) { return x.id === cpoId; });
      if (!cpo) return;
      cpo.assignedToSales = true;
      cpo.salesAssignee = fd.get('sales');
      cpo.items.forEach(function (it) {
        var exists = Store.state.pendingDemands.some(function (d) { return d.cpoItemId === it.id; });
        if (!exists && it.assignedQty < it.qty) {
          Store.state.pendingDemands.unshift({
            id: 'DM-' + Date.now() + Math.floor(Math.random() * 99), cpoId: cpo.id, cpoItemId: it.id,
            customerName: cpo.customerName, mpn: it.mpn, mfg: it.mfg, dc: it.dc, coo: it.coo,
            qty: it.qty - it.assignedQty, cpoUp: it.up, curr: cpo.curr, assignedVendorId: ''
          });
        }
      });
      markDone('cpo4', '已分配给销售 ' + cpo.salesAssignee);
      renderApp();
      openDetailDrawer('cpo', cpoId);
    };
  }

  function openCreateVendorForm() {
    var html = '<div class="form-card"><form id="f-new-ven">' +
      '<div class="form-group"><label class="form-label">供应商名称 <span class="req">*</span></label><input class="form-control" name="name" required placeholder="例如：华强芯源供应链有限公司" /></div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">国家 / 地区</label><select class="form-control" name="country"><option value="CN">CN</option><option value="HK">HK</option><option value="TW">TW</option></select></div>' +
        '<div class="form-group"><label class="form-label">采购币种</label><select class="form-control" name="curr"><option value="USD">USD</option><option value="RMB">RMB</option></select></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">付款条件</label><select class="form-control" name="payTerm"><option value="TT IN ADV">TT IN ADV</option><option value="NET 15">NET 15</option><option value="NET 30">NET 30</option></select></div>' +
      '<div class="form-group"><label class="form-label">办公地址</label><input class="form-control" name="addr" placeholder="供应商地址" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">创建供应商</button>' +
    '</form></div>';
    showDrawerShell('新建供应商', '步骤 1/5：创建主档', html, '', null);
    document.getElementById('f-new-ven').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var newId = String(251000000178 + Store.state.vendors.length);
      Store.state.vendors.unshift({
        id: newId, name: fd.get('name').trim(), country: fd.get('country'), curr: fd.get('curr'),
        payTerm: fd.get('payTerm'), owner: 'H-ACAN', status: 'Draft', addr: fd.get('addr').trim() || '未填写',
        contacts: [], accounts: []
      });
      markDone('v1', '已创建供应商 ' + newId);
      ui.tab = 'partners';
      ui.sub.partners = 'vendors';
      renderApp();
      openDetailDrawer('vendor', newId);
    };
  }

  function submitVendor(venId) {
    var v = Store.state.vendors.find(function (x) { return x.id === venId; });
    if (!v) return;
    v.status = 'AwaitApv';
    markDone('v2', '已提交供应商审核');
    renderApp();
    if (ui.drawer && ui.drawer.type === 'vendor') openDetailDrawer('vendor', venId);
  }

  function approveVendor(venId) {
    var v = Store.state.vendors.find(function (x) { return x.id === venId; });
    if (!v) return;
    v.status = 'Active';
    markDone('v3', '供应商审核已通过！');
    renderApp();
    if (ui.drawer && ui.drawer.type === 'vendor') openDetailDrawer('vendor', venId);
  }

  function openAddVendorContactForm(venId, backTarget) {
    var html = '<div class="form-card"><form id="f-ven-ct">' +
      '<div class="form-group"><label class="form-label">联系人姓名 <span class="req">*</span></label><input class="form-control" name="name" required placeholder="例如：李先生" /></div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">职位</label><input class="form-control" name="title" value="业务经理" /></div>' +
        '<div class="form-group"><label class="form-label">电话 <span class="req">*</span></label><input class="form-control" name="phone" required placeholder="139..." /></div>' +
      '</div>' +
      '<button type="submit" class="btn btn-primary btn-block">保存供应商联系人</button>' +
    '</form></div>';
    showDrawerShell('创建供应商联系人', '供应商 ' + venId, html, '', backTarget);
    document.getElementById('f-ven-ct').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var v = Store.state.vendors.find(function (x) { return x.id === venId; });
      if (!v) return;
      v.contacts.push({ id: 'VC-' + Date.now(), name: fd.get('name').trim(), title: fd.get('title').trim(), phone: fd.get('phone').trim(), email: '—' });
      markDone('v4', '已创建供应商联系人');
      renderApp();
      openDetailDrawer('vendor', venId);
    };
  }

  function openAddVendorBankForm(venId, backTarget) {
    var v = Store.state.vendors.find(function (x) { return x.id === venId; });
    var html = '<div class="form-card"><form id="f-ven-bk">' +
      '<div class="form-group"><label class="form-label">账户名称 (Acct.Name) <span class="req">*</span></label><input class="form-control" name="acctName" required value="' + esc(v ? v.name : '') + '" /></div>' +
      '<div class="form-group"><label class="form-label">银行账号 (Acct.No) <span class="req">*</span></label><input class="form-control mono" name="acctNo" required placeholder="6225..." /></div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">开户行 <span class="req">*</span></label><input class="form-control" name="bankName" required value="招商银行深圳支行" /></div>' +
        '<div class="form-group"><label class="form-label">币种</label><select class="form-control" name="curr"><option value="USD">USD</option><option value="RMB">RMB</option></select></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">SWIFT Code</label><input class="form-control mono" name="swift" value="CMBCCNBS" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">保存供应商银行账户</button>' +
    '</form></div>';
    showDrawerShell('创建供应商银行账户', '供应商 ' + venId, html, '', backTarget);
    document.getElementById('f-ven-bk').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      if (!v) return;
      v.accounts.push({
        id: 'VA-' + Date.now(), acctName: fd.get('acctName').trim(), acctNo: fd.get('acctNo').trim(),
        curr: fd.get('curr'), bankName: fd.get('bankName').trim(), branch: fd.get('bankName').trim(),
        swift: fd.get('swift').trim(), status: 'Normal'
      });
      markDone('v5', '已绑定供应商银行账户');
      renderApp();
      openDetailDrawer('vendor', venId);
    };
  }

  function openAssignVendorForm(demandId) {
    var dm = Store.state.pendingDemands.find(function (d) { return d.id === demandId; });
    if (!dm) return;
    var readyVendors = Store.state.vendors.filter(function (v) { return v.status === 'Active'; });
    if (readyVendors.length === 0) return toast('暂无已审核供应商，请先审核供应商');
    var opts = readyVendors.map(function (v) {
      return '<option value="' + esc(v.id) + '">' + esc(v.name) + ' [' + esc(v.curr) + ']' + (v.contacts.length === 0 ? ' (缺联系人)' : '') + '</option>';
    }).join('');
    var html = '<div class="form-card"><form id="f-asg-ven">' +
      '<div class="form-note">正在分配：<strong class="mono">' + esc(dm.mpn) + '</strong> × ' + dm.qty + ' pcs（来源 CPO ' + esc(dm.cpoId) + '）</div>' +
      '<div class="form-group"><label class="form-label">选择供应商 <span class="req">*</span></label><select class="form-control" name="vendorId">' + opts + '</select></div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">采购单价 <span class="req">*</span></label><input class="form-control mono" type="number" step="0.01" name="up" required value="' + (dm.cpoUp * 0.75).toFixed(2) + '" /></div>' +
        '<div class="form-group"><label class="form-label">收货仓库</label><select class="form-control" name="wh"><option value="深圳仓 (SZ-WH)">深圳仓 (SZ-WH)</option><option value="香港仓 (HK-WH)">香港仓 (HK-WH)</option></select></div>' +
      '</div>' +
      '<button type="submit" class="btn btn-primary btn-block">分配供应商并生成 VPO</button>' +
    '</form></div>';
    showDrawerShell('分配 VPO 给供应商', 'CPO ' + dm.cpoId, html, '', null);
    document.getElementById('f-asg-ven').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var ven = Store.state.vendors.find(function (v) { return v.id === fd.get('vendorId'); });
      if (!ven) return;
      if (ven.contacts.length === 0) return toast('所选供应商缺少联系人，请先到客商→供应商补充！');
      var newVpoId = String(231000000047 + Store.state.vpos.length);
      var up = Number(fd.get('up'));
      Store.state.vpos.unshift({
        id: newVpoId, vendorId: ven.id, vendorName: ven.name, curr: ven.curr, wh: fd.get('wh'),
        owner: 'H-ACAN', status: 'Draft', createdAt: todayStr(),
        items: [{ id: 'VI-' + Date.now(), cpoId: dm.cpoId, mpn: dm.mpn, mfg: dm.mfg, dc: dm.dc, coo: dm.coo, qty: dm.qty, up: up, receivedQty: 0, iirCreated: false }]
      });
      Store.state.finExList.unshift({
        id: String(811000000032 + Store.state.finExList.length), vpoId: newVpoId, vendorId: ven.id,
        vendorName: ven.name, curr: ven.curr, totalAmt: dm.qty * up, prepayAmt: 0, paidAmt: 0,
        invoiceNo: '', invoiceAmt: 0, invoiceFile: '', status: 'AwaitPrepay', records: []
      });
      Store.state.pendingDemands = Store.state.pendingDemands.filter(function (x) { return x.id !== dm.id; });
      markDone('vpo1', '已分配并生成 VPO ' + newVpoId);
      Store.markStep('vpo2');
      Store.markStep('vpo3');
      renderApp();
      openDetailDrawer('vpo', newVpoId);
    };
  }

  function openCreateVpoForm(presetVendorId, backTarget) {
    var readyVendors = Store.state.vendors.filter(function (v) { return v.status === 'Active'; });
    if (readyVendors.length === 0) return toast('请先审核至少 1 家供应商');
    var opts = readyVendors.map(function (v) {
      return '<option value="' + esc(v.id) + '" ' + (presetVendorId === v.id ? 'selected' : '') + '>' + esc(v.name) + ' (' + esc(v.curr) + ')</option>';
    }).join('');
    var html = '<div class="form-card"><form id="f-new-vpo">' +
      '<div class="form-group"><label class="form-label">选择供应商 <span class="req">*</span></label><select class="form-control" name="vendorId">' + opts + '</select></div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">收货仓库</label><select class="form-control" name="wh"><option value="深圳仓 (SZ-WH)">深圳仓 (SZ-WH)</option><option value="香港仓 (HK-WH)">香港仓 (HK-WH)</option></select></div>' +
        '<div class="form-group"><label class="form-label">币种</label><select class="form-control" name="curr"><option value="USD">USD</option><option value="RMB">RMB</option></select></div>' +
      '</div>' +
      '<button type="submit" class="btn btn-primary btn-block">创建 VPO 并去加 Item</button>' +
    '</form></div>';
    showDrawerShell('新增 VPO 采购订单', '创建采购主单', html, '', backTarget);
    document.getElementById('f-new-vpo').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var ven = Store.state.vendors.find(function (v) { return v.id === fd.get('vendorId'); });
      var newId = String(231000000047 + Store.state.vpos.length);
      Store.state.vpos.unshift({ id: newId, vendorId: ven.id, vendorName: ven.name, curr: fd.get('curr'), wh: fd.get('wh'), owner: 'H-ACAN', status: 'Draft', createdAt: todayStr(), items: [] });
      Store.state.finExList.unshift({
        id: String(811000000032 + Store.state.finExList.length), vpoId: newId, vendorId: ven.id,
        vendorName: ven.name, curr: fd.get('curr'), totalAmt: 0, prepayAmt: 0, paidAmt: 0,
        invoiceNo: '', invoiceAmt: 0, invoiceFile: '', status: 'AwaitPrepay', records: []
      });
      markDone('vpo2', '已新增 VPO ' + newId);
      ui.tab = 'orders';
      ui.sub.orders = 'vpo';
      renderApp();
      openDetailDrawer('vpo', newId);
    };
  }

  function openAddVpoItemForm(vpoId, backTarget) {
    var html = '<div class="form-card"><form id="f-vpo-it">' +
      '<div class="form-group"><label class="form-label">物料型号 (MPN) <span class="req">*</span></label><input class="form-control mono" name="mpn" required value="LM358DR" /></div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">原厂 (MFG)</label><input class="form-control" name="mfg" value="TI" /></div>' +
        '<div class="form-group"><label class="form-label">批次 (DC)</label><input class="form-control mono" name="dc" value="2635+" /></div>' +
      '</div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">采购数量 <span class="req">*</span></label><input class="form-control mono" type="number" name="qty" required value="500" min="1" /></div>' +
        '<div class="form-group"><label class="form-label">采购单价 <span class="req">*</span></label><input class="form-control mono" type="number" step="0.01" name="up" required value="1.80" /></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">关联 CPO 单号</label><input class="form-control mono" name="cpoId" value="131000000027" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">保存 VPO Item</button>' +
    '</form></div>';
    showDrawerShell('新增 VPO Item', 'VPO ' + vpoId, html, '', backTarget);
    document.getElementById('f-vpo-it').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var vpo = Store.state.vpos.find(function (x) { return x.id === vpoId; });
      if (!vpo) return;
      vpo.items.push({
        id: 'VI-' + Date.now(), cpoId: fd.get('cpoId').trim(), mpn: fd.get('mpn').trim(), mfg: fd.get('mfg').trim(),
        dc: fd.get('dc').trim(), coo: 'CN', qty: Number(fd.get('qty')), up: Number(fd.get('up')), receivedQty: 0, iirCreated: false
      });
      var fe = Store.state.finExList.find(function (f) { return f.vpoId === vpo.id; });
      if (fe) fe.totalAmt = calcVpoTotal(vpo);
      markDone('vpo3', '已新增 VPO Item');
      renderApp();
      openDetailDrawer('vpo', vpoId);
    };
  }

  function submitVpo(vpoId) {
    var vpo = Store.state.vpos.find(function (x) { return x.id === vpoId; });
    if (!vpo) return;
    if (vpo.items.length === 0) return toast('请先添加 VPO Item 再提交审批');
    vpo.status = 'AwaitApv';
    markDone('vpo4', 'VPO 已提交审批');
    renderApp();
    if (ui.drawer && ui.drawer.type === 'vpo') openDetailDrawer('vpo', vpoId);
  }

  function approveVpo(vpoId) {
    var vpo = Store.state.vpos.find(function (x) { return x.id === vpoId; });
    if (!vpo) return;
    vpo.status = 'Approved';
    markDone('vpo5', 'VPO 审批已通过');
    renderApp();
    if (ui.drawer && ui.drawer.type === 'vpo') openDetailDrawer('vpo', vpoId);
  }

  function escalateVpo(vpoId) {
    var vpo = Store.state.vpos.find(function (x) { return x.id === vpoId; });
    if (!vpo) return;
    vpo.status = 'Escalated';
    markDone('vpo6', 'VPO 已升级生效');
    renderApp();
    if (ui.drawer && ui.drawer.type === 'vpo') openDetailDrawer('vpo', vpoId);
  }

  function openCreateIirForm(vpoId, itemId, backTarget) {
    var vpo = Store.state.vpos.find(function (x) { return x.id === vpoId; });
    var item = vpo && vpo.items.find(function (i) { return i.id === itemId; });
    if (!vpo || !item) return;
    var html = '<div class="form-card"><form id="f-iir">' +
      '<div class="form-note">物料：<strong class="mono">' + esc(item.mpn) + '</strong> · VPO ' + esc(vpo.id) + '</div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">到货预报数 <span class="req">*</span></label><input class="form-control mono" type="number" name="qty" required value="' + item.qty + '" min="1" /></div>' +
        '<div class="form-group"><label class="form-label">实到批次 (DC)</label><input class="form-control mono" name="dc" value="' + esc(item.dc) + '" /></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">来货物流单号 <span class="req">*</span></label><input class="form-control mono" name="trackNo" required value="SF' + Math.floor(1000000000 + Math.random() * 8999999999) + '" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">创建入库信息并推送 QC</button>' +
    '</form></div>';
    showDrawerShell('VPO Item 创建入库信息', 'VPO ' + vpoId, html, '', backTarget);
    document.getElementById('f-iir').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var newIirId = 'IIR-' + (9001 + Store.state.qcInbounds.length);
      Store.state.qcInbounds.unshift({
        id: newIirId, vpoId: vpo.id, vpoItemId: item.id, vendorName: vpo.vendorName, mpn: item.mpn,
        mfg: item.mfg, dc: fd.get('dc').trim(), coo: item.coo, expectQty: Number(fd.get('qty')),
        passQty: 0, loc: '', trackNo: fd.get('trackNo').trim(), status: 'PendingQC', qcResult: ''
      });
      item.iirCreated = true;
      markDone('vpo7', '已创建入库单 ' + newIirId + '，同步至仓储 QC');
      renderApp();
      openDetailDrawer('vpo', vpoId);
    };
  }

  function openQcInboundForm(qcId, backTarget) {
    var q = Store.state.qcInbounds.find(function (x) { return x.id === qcId; });
    if (!q) return;
    var html = '<div class="form-card"><form id="f-qc">' +
      '<div class="form-note"><strong class="mono">' + esc(q.mpn) + '</strong> · 预报到货 ' + q.expectQty + ' pcs</div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">QC 质检结论</label><select class="form-control" name="result"><option value="PASS">PASS (全部合格)</option><option value="PARTIAL">部分合格</option></select></div>' +
        '<div class="form-group"><label class="form-label">合格入库数 <span class="req">*</span></label><input class="form-control mono" type="number" name="passQty" required value="' + q.expectQty + '" min="1" /></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">上架库位 (WH / Loc) <span class="req">*</span></label><input class="form-control mono" name="loc" required value="SZ-A01-03" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">确认 QC 入库并生成出库任务</button>' +
    '</form></div>';
    showDrawerShell('QC 质检入库', q.id, html, '', backTarget);
    document.getElementById('f-qc').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var passQty = Number(fd.get('passQty'));
      q.status = 'Stocked';
      q.qcResult = fd.get('result');
      q.passQty = passQty;
      q.loc = fd.get('loc').trim();

      var vpo = Store.state.vpos.find(function (v) { return v.id === q.vpoId; });
      var cpoIdRef = '131000000027';
      var cusNameRef = 'Apex Microelectronics Ltd.';
      if (vpo) {
        var vItem = vpo.items.find(function (i) { return i.id === q.vpoItemId; });
        if (vItem) {
          vItem.receivedQty += passQty;
          if (vItem.cpoId) {
            cpoIdRef = vItem.cpoId;
            var cRef = Store.state.cpos.find(function (c) { return c.id === cpoIdRef; });
            if (cRef) cusNameRef = cRef.customerName;
          }
        }
      }
      Store.state.deliveries.unshift({
        id: 'DEL-' + (6001 + Store.state.deliveries.length), cpoId: cpoIdRef, customerName: cusNameRef,
        mpn: q.mpn, mfg: q.mfg, qty: passQty, wh: q.loc, status: 'PendingPack',
        cartons: 0, gw: 0, nw: 0, dim: '', photos: [], salesApprovedBy: '', trackNo: '', bookingNo: '', shipDate: ''
      });
      markDone('wh1', 'QC 入库完成！已生成待打包出库单');
      renderApp();
      openDetailDrawer('qc', qcId);
    };
  }

  function openPackForm(delId, backTarget) {
    var d = Store.state.deliveries.find(function (x) { return x.id === delId; });
    if (!d) return;
    var html = '<div class="form-card"><form id="f-pack">' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">总箱数 (CARTONS) <span class="req">*</span></label><input class="form-control mono" type="number" name="cartons" required value="3" min="1" /></div>' +
        '<div class="form-group"><label class="form-label">外箱尺寸 (CM)</label><input class="form-control mono" name="dim" value="40×30×25" /></div>' +
      '</div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">毛重 G.W.(KG) <span class="req">*</span></label><input class="form-control mono" type="number" step="0.1" name="gw" required value="8.5" /></div>' +
        '<div class="form-group"><label class="form-label">净重 N.W.(KG) <span class="req">*</span></label><input class="form-control mono" type="number" step="0.1" name="nw" required value="7.8" /></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">装箱照片附件（模拟）</label><input class="form-control" name="photos" value="外箱箱唛照.jpg, 防静电内袋照.jpg" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">完成打包并推送销售预览</button>' +
    '</form></div>';
    showDrawerShell('出库打包称重', d.id, html, '', backTarget);
    document.getElementById('f-pack').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      d.cartons = Number(fd.get('cartons'));
      d.dim = fd.get('dim').trim();
      d.gw = Number(fd.get('gw'));
      d.nw = Number(fd.get('nw'));
      d.photos = fd.get('photos').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      d.status = 'AwaitSalesPreview';
      markDone('wh2', '已完成出库打包，待销售预览通过');
      renderApp();
      openDetailDrawer('deliver', delId);
    };
  }

  function openShipForm(delId, backTarget) {
    var d = Store.state.deliveries.find(function (x) { return x.id === delId; });
    if (!d) return;
    var html = '<div class="form-card"><form id="f-ship">' +
      '<div class="form-note">销售 ' + esc(d.salesApprovedBy || 'H-ACAN') + ' 已确认打包无误，录入运单完成出库扣减。</div>' +
      '<div class="form-group"><label class="form-label">运单号 (TrackNo.) <span class="req">*</span></label><input class="form-control mono" name="trackNo" required value="DHL7844120091" /></div>' +
      '<div class="form-group"><label class="form-label">订舱 / 提单号 (BOOKING#)</label><input class="form-control mono" name="bookingNo" value="BKG-20261209-88" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">确认正式出库</button>' +
    '</form></div>';
    showDrawerShell('正式出库发货', d.id, html, '', backTarget);
    document.getElementById('f-ship').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      d.trackNo = fd.get('trackNo').trim();
      d.bookingNo = fd.get('bookingNo').trim();
      d.shipDate = todayStr();
      d.status = 'Shipped';
      var cpo = Store.state.cpos.find(function (c) { return c.id === d.cpoId; });
      if (cpo) cpo.shippedQtyTotal += Number(d.qty || 0);
      markDone('wh4', '正式出库完成！运单 ' + d.trackNo);
      renderApp();
      openDetailDrawer('deliver', delId);
    };
  }

  function openFinInPayForm(finId, mode, backTarget) {
    var fi = Store.state.finInList.find(function (x) { return x.id === finId; });
    if (!fi) return;
    var isPrepay = mode === 'prepay';
    var remain = Math.max(0, fi.totalAmt - fi.receivedAmt);
    var html = '<div class="form-card"><form id="f-fin-in-p">' +
      '<div class="form-note">客户：' + esc(fi.customerName) + ' · 待收余额 ' + fmtMoney(remain, fi.curr) + '</div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">本次金额 (' + esc(fi.curr) + ') <span class="req">*</span></label><input class="form-control mono" type="number" step="0.01" name="amt" required value="' + (remain > 0 ? remain : 500) + '" /></div>' +
        '<div class="form-group"><label class="form-label">收款银行</label><select class="form-control" name="bank"><option value="HSBC HK USD">HSBC HK USD</option><option value="招商银行深圳基本户">招商银行深圳基本户</option></select></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">水单编号</label><input class="form-control mono" name="ref" value="SLIP-' + Math.floor(10000 + Math.random() * 89999) + '" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">确认登记入账</button>' +
    '</form></div>';
    showDrawerShell(isPrepay ? '登记客户预收款' : '登记客户收款', fi.id, html, '', backTarget);
    document.getElementById('f-fin-in-p').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var amt = Number(fd.get('amt'));
      if (isPrepay) fi.prepayAmt += amt;
      fi.receivedAmt += amt;
      fi.records.unshift({ type: isPrepay ? '预收款' : '收款核销', amt: amt, date: todayStr(), bank: fd.get('bank'), ref: fd.get('ref').trim() });
      if (fi.receivedAmt >= fi.totalAmt && fi.totalAmt > 0) fi.status = 'Settled';
      markDone(isPrepay ? 'fin_in_prepay' : 'fin_in_rec', (isPrepay ? '客户预收款' : '客户收款') + '已入账');
      renderApp();
      openDetailDrawer('finIn', finId);
    };
  }

  function openFinInInvForm(finId, backTarget) {
    var fi = Store.state.finInList.find(function (x) { return x.id === finId; });
    if (!fi) return;
    var html = '<div class="form-card"><form id="f-fin-in-inv">' +
      '<div class="form-group"><label class="form-label">应收发票号 (InvID) <span class="req">*</span></label><input class="form-control mono" name="invNo" required value="INV-HC-' + Math.floor(1000 + Math.random() * 8999) + '" /></div>' +
      '<div class="form-group"><label class="form-label">开票金额 (' + esc(fi.curr) + ') <span class="req">*</span></label><input class="form-control mono" type="number" step="0.01" name="amt" required value="' + fi.totalAmt + '" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">确认开票</button>' +
    '</form></div>';
    showDrawerShell('客户开具应收发票', fi.cpoId, html, '', backTarget);
    document.getElementById('f-fin-in-inv').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      fi.invoiceNo = fd.get('invNo').trim();
      fi.invoiceAmt = Number(fd.get('amt'));
      markDone('fin_in_inv', '已开具应收发票 ' + fi.invoiceNo);
      renderApp();
      openDetailDrawer('finIn', finId);
    };
  }

  function openFinExPayForm(finId, mode, backTarget) {
    var fe = Store.state.finExList.find(function (x) { return x.id === finId; });
    if (!fe) return;
    var ven = Store.state.vendors.find(function (v) { return v.id === fe.vendorId; });
    var acc = ven && ven.accounts[0];
    if (!acc) return toast('该供应商尚未建银行账户，请先去客商→供应商添加！');
    var isPrepay = mode === 'prepay';
    var remain = Math.max(0, fe.totalAmt - fe.paidAmt);
    var html = '<div class="form-card"><form id="f-fin-ex-p">' +
      '<div class="form-note">收款账号：<strong>' + esc(acc.bankName) + ' · ' + esc(acc.acctNo) + '</strong>（自动带出）</div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">付款金额 (' + esc(fe.curr) + ') <span class="req">*</span></label><input class="form-control mono" type="number" step="0.01" name="amt" required value="' + (remain > 0 ? remain : 500) + '" /></div>' +
        '<div class="form-group"><label class="form-label">付款方式</label><select class="form-control" name="mode"><option value="TT 电汇">TT 电汇</option><option value="网银直付">网银直付</option></select></div>' +
      '</div>' +
      '<div class="form-group"><label class="form-label">付款凭证编号</label><input class="form-control mono" name="ref" value="PAY-' + Math.floor(10000 + Math.random() * 89999) + '" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">确认付款并留存水单</button>' +
    '</form></div>';
    showDrawerShell(isPrepay ? '给供应商预付款' : '支付供应商货款', fe.id, html, '', backTarget);
    document.getElementById('f-fin-ex-p').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      var amt = Number(fd.get('amt'));
      if (isPrepay) { fe.prepayAmt += amt; fe.status = 'Prepaid'; }
      fe.paidAmt += amt;
      if (fe.paidAmt >= fe.totalAmt && fe.totalAmt > 0) fe.status = fe.invoiceFile ? 'Closed' : 'Paid';
      fe.records.unshift({ type: isPrepay ? '供应商预付款' : '货款支付', amt: amt, date: todayStr(), bank: acc.bankName + ' (' + fd.get('mode') + ')', ref: fd.get('ref').trim() });
      markDone(isPrepay ? 'fin_ex_prepay' : 'fin_ex_pay', (isPrepay ? '供应商预付款' : '供应商付款') + '已完成');
      renderApp();
      openDetailDrawer('finEx', finId);
    };
  }

  function openFinExInvForm(finId, backTarget) {
    var fe = Store.state.finExList.find(function (x) { return x.id === finId; });
    if (!fe) return;
    var html = '<div class="form-card"><form id="f-fin-ex-inv">' +
      '<div class="form-group"><label class="form-label">供应商发票号 <span class="req">*</span></label><input class="form-control mono" name="invNo" required value="VEN-INV-' + Math.floor(1000 + Math.random() * 8999) + '" /></div>' +
      '<div class="form-group"><label class="form-label">发票金额 (' + esc(fe.curr) + ') <span class="req">*</span></label><input class="form-control mono" type="number" step="0.01" name="amt" required value="' + fe.totalAmt + '" /></div>' +
      '<div class="form-group"><label class="form-label">选择附件 (.pdf / .xlsx)</label><input class="form-control" type="file" id="inv-file-input" /></div>' +
      '<div class="form-group"><label class="form-label">附件文件名</label><input class="form-control mono" name="fileName" id="inv-file-name" value="供应商对账发票_' + esc(fe.vpoId) + '.xlsx" /></div>' +
      '<button type="submit" class="btn btn-primary btn-block">上传发票并核销归档</button>' +
    '</form></div>';
    showDrawerShell('供应商发票上传', fe.vpoId, html, '', backTarget);
    var fileInput = document.getElementById('inv-file-input');
    var nameInput = document.getElementById('inv-file-name');
    fileInput.onchange = function () { if (fileInput.files && fileInput.files[0]) nameInput.value = fileInput.files[0].name; };
    document.getElementById('f-fin-ex-inv').onsubmit = function (e) {
      e.preventDefault();
      var fd = new FormData(e.target);
      fe.invoiceNo = fd.get('invNo').trim();
      fe.invoiceAmt = Number(fd.get('amt'));
      fe.invoiceFile = fd.get('fileName').trim() || 'vendor_invoice.pdf';
      if (fe.paidAmt >= fe.totalAmt && fe.totalAmt > 0) fe.status = 'Closed';
      markDone('fin_ex_inv', '已上传供应商发票：' + fe.invoiceFile);
      renderApp();
      openDetailDrawer('finEx', finId);
    };
  }

  /* ==================== 邮件中心下单需求串联 ==================== */
  function copyMailOrderLink(mailId) {
    var base = global.location.href.split('?')[0];
    var url = base + '?action=mail_order&mailId=' + encodeURIComponent(mailId);
    if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
      global.navigator.clipboard.writeText(url).then(function () {
        toast('已复制外部带参跳转链接：?action=mail_order&mailId=' + mailId);
      }, function () {
        toast('带参跳转地址：?action=mail_order&mailId=' + mailId);
      });
    } else {
      toast('带参跳转地址：?action=mail_order&mailId=' + mailId);
    }
  }

  function openMailOrderConvertDrawer(mailId) {
    var s = Store.state;
    var mo = (s.mailOrders || []).find(function (m) { return m.id === mailId; });
    if (!mo) return toast('未找到对应的邮件下单需求：' + mailId);

    if (mo.status === 'Converted' && mo.convertedCpoId) {
      toast('该邮件已转 CPO ' + mo.convertedCpoId + '，已防重复拦截');
      openDetailDrawer('cpo', mo.convertedCpoId);
      return;
    }

    var activeCustomers = s.customers.filter(function (c) { return c.status === 'Active'; });
    var matched = activeCustomers.find(function (c) {
      return c.id === mo.matchedCustomerId || c.name.toLowerCase() === mo.customerName.toLowerCase();
    });
    var customerOpts = activeCustomers.map(function (c) {
      var sel = matched && matched.id === c.id ? 'selected' : '';
      return '<option value="' + esc(c.id) + '" ' + sel + '>' + esc(c.name) + ' (' + esc(c.curr) + ')</option>';
    }).join('');

    var draftItems = (mo.items || []).map(function (it) {
      return {
        mpn: it.mpn || '',
        mfg: it.mfg || '',
        dc: it.dc || '',
        coo: it.coo || 'CN',
        qty: Number(it.qty || 0),
        up: Number(it.up || 0)
      };
    });

    function getDraftCurr() {
      var sel = document.querySelector('#f-mail-to-cpo select[name="curr"]');
      return sel ? sel.value : mo.curr;
    }

    function calcDraftTotal() {
      return draftItems.reduce(function (sum, it) {
        return sum + Number(it.qty || 0) * Number(it.up || 0);
      }, 0);
    }

    var html = '<div class="detail-section"><div class="detail-section-head"><h3>来源邮件解析上下文</h3>' + badgeHtml(mo.status) + '</div>' +
      '<div class="kv-grid">' +
        '<div class="kv-cell full"><span class="k">邮件主题</span><span class="v">' + esc(mo.subject) + '</span></div>' +
        '<div class="kv-cell"><span class="k">发件人</span><span class="v">' + esc(mo.senderName) + ' (' + esc(mo.senderEmail) + ')</span></div>' +
        '<div class="kv-cell"><span class="k">原邮件附件</span><span class="v mono">' + esc(mo.attachment || '无附件') + '</span></div>' +
        '<div class="kv-cell full"><span class="k">邮件中心需求摘要</span><span class="v">' + esc(mo.summary) + '</span></div>' +
      '</div></div>';

    if (!matched) {
      html += '<div class="form-note" style="border-color:var(--danger-border);background:var(--danger-bg);color:var(--danger-text);">未匹配到已审核客户「' + esc(mo.customerName) + '」，可选择现有已生效客户或先去客商管理新建并审核客户。</div>';
    }

    html += '<div class="form-card"><form id="f-mail-to-cpo">' +
      '<div class="detail-section-head" style="margin-bottom:12px;"><h3>核对生成 CPO 主档</h3><span class="status-badge done">支持手动修正</span></div>' +
      '<div class="form-group"><label class="form-label">匹配客户（已审核生效） <span class="req">*</span></label>' +
        '<select class="form-control" name="customerId">' + customerOpts + '</select></div>' +
      '<div class="form-row-2">' +
        '<div class="form-group"><label class="form-label">客户 PO# <span class="req">*</span></label><input class="form-control mono" name="cusPO" required value="' + esc(mo.cusPO) + '" /></div>' +
        '<div class="form-group"><label class="form-label">结算币种</label><select class="form-control" name="curr" id="mail-curr-select"><option value="USD" ' + (mo.curr === 'USD' ? 'selected' : '') + '>USD</option><option value="RMB" ' + (mo.curr === 'RMB' ? 'selected' : '') + '>RMB</option></select></div>' +
      '</div>' +
      '<div class="form-group" style="margin-bottom:0;"><label class="form-label">付款条件</label><select class="form-control" name="payTerm"><option value="NET 30" ' + (mo.payTerm === 'NET 30' ? 'selected' : '') + '>NET 30</option><option value="TT IN ADV" ' + (mo.payTerm === 'TT IN ADV' ? 'selected' : '') + '>TT IN ADV</option><option value="COD" ' + (mo.payTerm === 'COD' ? 'selected' : '') + '>COD</option></select></div>' +
      '</form></div>';

    html += '<div class="detail-section" style="margin-top:12px;">' +
      '<div class="detail-section-head">' +
        '<div><h3>自动带入明细（可编辑修正 <span id="mail-items-count">' + draftItems.length + '</span> 项）</h3><span class="cell-sub">若解析有误，可直接改型号、数量、单价或增删行</span></div>' +
        '<div style="display:flex;align-items:center;gap:8px;"><strong class="mono" id="mail-total-amt">' + fmtMoney(calcDraftTotal(), mo.curr) + '</strong><button type="button" class="btn btn-secondary btn-sm" id="d-mail-add-item">+ 补加明细</button></div>' +
      '</div>' +
      '<div id="mail-items-list"></div>' +
    '</div>';

    var foot = '<button type="button" class="btn btn-secondary" id="d-mail-go-cus">去客商建档</button>' +
      '<button type="button" class="btn btn-primary" style="flex:1;" id="d-mail-confirm">确认生成 CPO 并回写邮件中心</button>';

    showDrawerShell('邮件需求转 CPO', mo.id + ' · ' + mo.receivedAt, html, foot, null);

    function refreshTotalsInPlace() {
      var curr = getDraftCurr();
      var totalEl = document.getElementById('mail-total-amt');
      if (totalEl) totalEl.textContent = fmtMoney(calcDraftTotal(), curr);
      draftItems.forEach(function (it, idx) {
        var subEl = document.querySelector('[data-row-sub="' + idx + '"]');
        if (subEl) subEl.textContent = fmtMoney(Number(it.qty || 0) * Number(it.up || 0), curr);
      });
    }

    function renderMailItemsEditor() {
      var listEl = document.getElementById('mail-items-list');
      var countEl = document.getElementById('mail-items-count');
      if (!listEl) return;
      var curr = getDraftCurr();
      if (countEl) countEl.textContent = draftItems.length;

      if (draftItems.length === 0) {
        listEl.innerHTML = '<p class="cell-warn">明细为空，请点击右上角「+ 补加明细」添加至少 1 条物料。</p>';
        refreshTotalsInPlace();
        return;
      }

      listEl.innerHTML = draftItems.map(function (it, idx) {
        return '<div class="edit-item-card" data-edit-idx="' + idx + '">' +
          '<div class="edit-item-head">' +
            '<strong>明细 #' + (idx + 1) + '</strong>' +
            '<div class="edit-item-actions">' +
              '<strong class="mono" data-row-sub="' + idx + '">' + fmtMoney(Number(it.qty || 0) * Number(it.up || 0), curr) + '</strong>' +
              '<button type="button" class="btn-text-danger" data-del-item="' + idx + '">删除</button>' +
            '</div>' +
          '</div>' +
          '<div class="form-row-3" style="margin-bottom:8px;">' +
            '<div class="form-group" style="margin-bottom:0;grid-column:span 2;"><label class="form-label">原厂型号 (MPN) <span class="req">*</span></label><input class="form-control sm mono" data-field="mpn" data-idx="' + idx + '" value="' + esc(it.mpn) + '" placeholder="必填型号" /></div>' +
            '<div class="form-group" style="margin-bottom:0;"><label class="form-label">原厂 (MFG)</label><input class="form-control sm" data-field="mfg" data-idx="' + idx + '" value="' + esc(it.mfg) + '" /></div>' +
          '</div>' +
          '<div class="form-row-2" style="margin-bottom:8px;">' +
            '<div class="form-group" style="margin-bottom:0;"><label class="form-label">数量 (Qty) <span class="req">*</span></label><input class="form-control sm mono" type="number" min="1" data-field="qty" data-idx="' + idx + '" value="' + esc(it.qty) + '" /></div>' +
            '<div class="form-group" style="margin-bottom:0;"><label class="form-label">客户单价 (UP) <span class="req">*</span></label><input class="form-control sm mono" type="number" step="0.01" min="0" data-field="up" data-idx="' + idx + '" value="' + esc(it.up) + '" /></div>' +
          '</div>' +
          '<div class="form-row-2">' +
            '<div class="form-group" style="margin-bottom:0;"><label class="form-label">批次 (DC)</label><input class="form-control sm mono" data-field="dc" data-idx="' + idx + '" value="' + esc(it.dc) + '" /></div>' +
            '<div class="form-group" style="margin-bottom:0;"><label class="form-label">原产地 (COO)</label><input class="form-control sm" data-field="coo" data-idx="' + idx + '" value="' + esc(it.coo) + '" /></div>' +
          '</div>' +
        '</div>';
      }).join('');

      listEl.querySelectorAll('[data-field]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var idx = Number(inp.getAttribute('data-idx'));
          var field = inp.getAttribute('data-field');
          if (!draftItems[idx]) return;
          if (field === 'qty' || field === 'up') {
            draftItems[idx][field] = Number(inp.value || 0);
            refreshTotalsInPlace();
          } else {
            draftItems[idx][field] = inp.value;
          }
        });
      });

      listEl.querySelectorAll('[data-del-item]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-del-item'));
          draftItems.splice(idx, 1);
          renderMailItemsEditor();
        });
      });

      refreshTotalsInPlace();
    }

    renderMailItemsEditor();

    document.getElementById('mail-curr-select').onchange = refreshTotalsInPlace;
    document.getElementById('d-mail-add-item').onclick = function () {
      draftItems.push({ mpn: '', mfg: 'ST', dc: '2636+', coo: 'CN', qty: 100, up: 1.0 });
      renderMailItemsEditor();
      var newInputs = document.querySelectorAll('#mail-items-list [data-field="mpn"]');
      if (newInputs.length > 0) newInputs[newInputs.length - 1].focus();
    };

    document.getElementById('d-mail-go-cus').onclick = function () {
      closeDrawer();
      ui.tab = 'partners';
      ui.sub.partners = 'customers';
      renderApp();
    };

    document.getElementById('d-mail-confirm').onclick = function () {
      if (mo.status === 'Converted' && mo.convertedCpoId) {
        toast('该邮件已转 CPO ' + mo.convertedCpoId + '，不可重复下单');
        openDetailDrawer('cpo', mo.convertedCpoId);
        return;
      }
      var formEl = document.getElementById('f-mail-to-cpo');
      var fd = new FormData(formEl);
      var cus = s.customers.find(function (c) { return c.id === fd.get('customerId'); });
      if (!cus) return toast('请选择有效的已审核客户');

      var cusPOVal = (fd.get('cusPO') || '').trim();
      if (!cusPOVal) return toast('请填写客户 PO#');

      if (draftItems.length === 0) return toast('请至少保留或补加 1 条 CPO 明细');
      for (var i = 0; i < draftItems.length; i++) {
        var row = draftItems[i];
        if (!row.mpn || !row.mpn.trim()) {
          toast('第 ' + (i + 1) + ' 条明细的型号 (MPN) 不能为空');
          var targetMpn = document.querySelector('#mail-items-list [data-idx="' + i + '"][data-field="mpn"]');
          if (targetMpn) targetMpn.focus();
          return;
        }
        if (!(Number(row.qty) > 0)) {
          toast('第 ' + (i + 1) + ' 条明细的数量必须大于 0');
          return;
        }
        if (Number(row.up) < 0 || isNaN(Number(row.up))) {
          toast('第 ' + (i + 1) + ' 条明细的单价不能为负数');
          return;
        }
      }

      var newCpoId = String(131000000027 + s.cpos.length + 1);
      var newItems = draftItems.map(function (it, idx) {
        return {
          id: 'CI-' + Date.now() + '-' + idx,
          mpn: it.mpn.trim(),
          mfg: (it.mfg || '').trim() || '—',
          dc: (it.dc || '').trim() || '—',
          coo: (it.coo || '').trim() || 'CN',
          qty: Number(it.qty),
          up: Number(it.up),
          assignedQty: 0,
          shippedQty: 0
        };
      });

      var newCpo = {
        id: newCpoId,
        customerId: cus.id,
        customerName: cus.name,
        cusPO: cusPOVal,
        curr: fd.get('curr'),
        payTerm: fd.get('payTerm'),
        owner: 'H-ACAN',
        salesAssignee: '',
        status: 'Open',
        assignedToSales: false,
        shippedQtyTotal: 0,
        createdAt: todayStr(),
        sourceMailId: mo.id,
        items: newItems
      };

      s.cpos.unshift(newCpo);
      s.finInList.unshift({
        id: 'FIN-IN-' + (301 + s.finInList.length),
        cpoId: newCpoId,
        customerId: cus.id,
        customerName: cus.name,
        curr: newCpo.curr,
        totalAmt: calcCpoTotal(newCpo),
        prepayAmt: 0,
        receivedAmt: 0,
        invoiceNo: '',
        invoiceAmt: 0,
        status: 'AwaitRec',
        records: []
      });

      mo.cusPO = newCpo.cusPO;
      mo.curr = newCpo.curr;
      mo.payTerm = newCpo.payTerm;
      mo.items = newItems.map(function (it) {
        return { mpn: it.mpn, mfg: it.mfg, dc: it.dc, coo: it.coo, qty: it.qty, up: it.up };
      });
      mo.status = 'Converted';
      mo.convertedCpoId = newCpoId;
      mo.syncedAt = todayStr();

      Store.markStep('mail_convert');
      Store.markStep('cpo1');
      Store.markStep('cpo2');
      toast('已按修正后明细生成 CPO ' + newCpoId + ' 并回写邮件中心！');
      ui.tab = 'orders';
      ui.sub.orders = 'cpo';
      renderApp();
      openDetailDrawer('cpo', newCpoId);
    };
  }

  function handleUrlBootstrap() {
    if (!global.URLSearchParams || !global.location || !global.location.search) return;
    var params = new global.URLSearchParams(global.location.search);
    var action = params.get('action');
    if (action !== 'mail_order') return;

    var mailId = params.get('mailId') || 'MAIL-20261209-01';
    var s = Store.state;
    var existing = (s.mailOrders || []).find(function (m) { return m.id === mailId; });

    if (!existing && (params.get('customer') || params.get('mpn'))) {
      var cusName = params.get('customer') || 'Apex Microelectronics Ltd.';
      var matchedCus = s.customers.find(function (c) {
        return c.name.toLowerCase() === cusName.toLowerCase() || c.id === params.get('customerId');
      });
      existing = {
        id: mailId,
        subject: params.get('subject') || '[邮件中心转单] ' + cusName,
        senderName: params.get('senderName') || '客户联系人',
        senderEmail: params.get('senderEmail') || 'buyer@customer.com',
        receivedAt: todayStr() + ' 11:30',
        customerName: cusName,
        matchedCustomerId: matchedCus ? matchedCus.id : '',
        cusPO: params.get('cusPO') || 'PO-MAIL-' + Math.floor(1000 + Math.random() * 8999),
        curr: params.get('curr') || 'USD',
        payTerm: params.get('payTerm') || 'NET 30',
        attachment: params.get('attachment') || 'PO_Attachment.pdf',
        summary: '由邮件中心通过外部带参链接自动传入的客户下单需求。',
        items: [{
          mpn: params.get('mpn') || 'STM32F407VGT6',
          mfg: params.get('mfg') || 'ST',
          dc: params.get('dc') || '2636+',
          coo: params.get('coo') || 'CN',
          qty: Number(params.get('qty') || 500),
          up: Number(params.get('up') || 4.0)
        }],
        status: 'PendingConvert',
        convertedCpoId: '',
        syncedAt: ''
      };
      s.mailOrders.unshift(existing);
      Store.save();
    }

    ui.tab = 'orders';
    ui.sub.orders = 'mail';
    renderApp();
    if (existing) {
      openMailOrderConvertDrawer(existing.id);
    }
  }

  /* ==================== 全局渲染与初始化 ==================== */
  function renderApp() {
    document.querySelectorAll('.nav-item, .m-tab').forEach(function (el) {
      if (el.getAttribute('data-tab') === ui.tab) el.classList.add('active');
      else el.classList.remove('active');
    });
    updateNavCounts();
    renderTopbar();
    renderWorkspaceMain();
  }

  function resetAll() {
    Store.reset();
    closeDrawer();
    ui.tab = 'workbench';
    ui.roleFilter = 'all';
    ui.searchQuery = '';
    var searchEl = document.getElementById('global-search-input');
    if (searchEl) searchEl.value = '';
    toast('已重置所有演示数据与通关进度');
    renderApp();
  }

  function bindGlobalEvents() {
    document.querySelectorAll('.nav-item, .m-tab').forEach(function (el) {
      el.addEventListener('click', function () {
        closeDrawer();
        ui.tab = el.getAttribute('data-tab');
        ui.searchQuery = '';
        var searchEl = document.getElementById('global-search-input');
        if (searchEl) searchEl.value = '';
        renderApp();
      });
    });

    var searchInput = document.getElementById('global-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        ui.searchQuery = searchInput.value;
        renderWorkspaceMain();
      });
    }

    document.getElementById('drawer-close-btn').addEventListener('click', closeDrawer);
    document.getElementById('drawer-backdrop').addEventListener('click', function (e) {
      if (e.target === e.currentTarget) closeDrawer();
    });

    document.getElementById('btn-toggle-compare').addEventListener('click', function () {
      ui.showCompare = !ui.showCompare;
      document.getElementById('compare-state-label').textContent = ui.showCompare ? '开' : '关';
      renderTopbar();
    });

    document.getElementById('btn-open-checklist').addEventListener('click', openChecklistDrawer);
    document.getElementById('btn-sidebar-checklist').addEventListener('click', openChecklistDrawer);
    document.getElementById('btn-sidebar-reset').addEventListener('click', resetAll);
    document.getElementById('btn-mobile-reset').addEventListener('click', resetAll);
  }

  document.addEventListener('DOMContentLoaded', function () {
    Store.load();
    bindGlobalEvents();
    renderApp();
    handleUrlBootstrap();
  });
})(window);
