(function (global) {
  'use strict';

  var STORAGE_KEY = 'huntchip_erp_v3_demo_state_v1';

  var CHECKLIST_GROUPS = [
    {
      id: 'g0',
      title: '〇、邮件中心联动（1 项）',
      steps: [
        { key: 'mail_convert', label: '1. 邮件下单需求转 CPO', tab: 'orders', sub: 'mail' }
      ]
    },
    {
      id: 'g1',
      title: '一、客户管理（4 步）',
      steps: [
        { key: 'c1', label: '1. 创建客户', tab: 'partners', sub: 'customers' },
        { key: 'c2', label: '2. 创建客户联系人', tab: 'partners', sub: 'customers' },
        { key: 'c3', label: '3. 提交审核', tab: 'partners', sub: 'customers' },
        { key: 'c4', label: '4. 审核客户', tab: 'partners', sub: 'customers' }
      ]
    },
    {
      id: 'g2',
      title: '二、CPO 客户订单（4 步）',
      steps: [
        { key: 'cpo1', label: '1. 添加 CPO', tab: 'orders', sub: 'cpo' },
        { key: 'cpo2', label: '2. 添加 CPO Item', tab: 'orders', sub: 'cpo' },
        { key: 'cpo3', label: '3. CPO 升级', tab: 'orders', sub: 'cpo' },
        { key: 'cpo4', label: '4. 分配 CPO 给销售', tab: 'orders', sub: 'cpo' }
      ]
    },
    {
      id: 'g3',
      title: '三、供应商管理（5 步）',
      steps: [
        { key: 'v1', label: '1. 创建供应商', tab: 'partners', sub: 'vendors' },
        { key: 'v2', label: '2. 提交供应商审核', tab: 'partners', sub: 'vendors' },
        { key: 'v3', label: '3. 审核供应商', tab: 'partners', sub: 'vendors' },
        { key: 'v4', label: '4. 创建供应商联系人', tab: 'partners', sub: 'vendors' },
        { key: 'v5', label: '5. 创建供应商银行账户', tab: 'partners', sub: 'vendors' }
      ]
    },
    {
      id: 'g4',
      title: '四、VPO 采购订单（7 步）',
      steps: [
        { key: 'vpo1', label: '1. 分配 VPO 给供应商', tab: 'orders', sub: 'vpo' },
        { key: 'vpo2', label: '2. 新增 VPO', tab: 'orders', sub: 'vpo' },
        { key: 'vpo3', label: '3. 新增 VPO Item', tab: 'orders', sub: 'vpo' },
        { key: 'vpo4', label: '4. VPO 提交审批', tab: 'orders', sub: 'vpo' },
        { key: 'vpo5', label: '5. VPO 审批', tab: 'orders', sub: 'vpo' },
        { key: 'vpo6', label: '6. VPO 升级', tab: 'orders', sub: 'vpo' },
        { key: 'vpo7', label: '7. VPO Item 创建入库信息', tab: 'orders', sub: 'vpo' }
      ]
    },
    {
      id: 'g5',
      title: '五、仓储 QC 与出库（4 步）',
      steps: [
        { key: 'wh1', label: '1. QC 入库', tab: 'warehouse', sub: 'qc' },
        { key: 'wh2', label: '2. 出库打包', tab: 'warehouse', sub: 'deliver' },
        { key: 'wh3', label: '3. 打包预览和通过(销售)', tab: 'warehouse', sub: 'deliver' },
        { key: 'wh4', label: '4. 出库发货', tab: 'warehouse', sub: 'deliver' }
      ]
    },
    {
      id: 'g6',
      title: '六、财务收付款与发票（6 项）',
      steps: [
        { key: 'fin_in_prepay', label: '1. 客户预收款', tab: 'finance', sub: 'in' },
        { key: 'fin_in_rec', label: '2. 客户收款', tab: 'finance', sub: 'in' },
        { key: 'fin_in_inv', label: '3. 客户开发票', tab: 'finance', sub: 'in' },
        { key: 'fin_ex_prepay', label: '4. 供应商预付款', tab: 'finance', sub: 'ex' },
        { key: 'fin_ex_pay', label: '5. 供应商付款', tab: 'finance', sub: 'ex' },
        { key: 'fin_ex_inv', label: '6. 供应商发票上传', tab: 'finance', sub: 'ex' }
      ]
    }
  ];

  var COMPARE_NOTES = {
    workbench: '<strong>改造对照：</strong>旧版工作台将 5 个角色 31 张迷你表格平铺堆叠；新版采用极简白灰扁平布局，按角色聚合当前最紧急待办，点击任意行在右侧单层抽屉直达处理。',
    partners: '<strong>改造对照：</strong>旧版客户 56 列、供应商 45 列且建档与联系人/银行卡割裂；新版收敛为 6 列自适应桌面表格（移动端自动转卡片），抽屉内自带「准入完整度检查」。',
    orders: '<strong>改造对照：</strong>旧版 CPO 列表缺「+ CPO」按钮、VPO 达 62 列且含重复列名；新版顶栏直出主新建按钮，并支持直接承接「邮件中心」下单需求一键转 CPO 与防重复建单。',
    warehouse: '<strong>改造对照：</strong>旧版仓储拆为 9 个菜单且 49~51 列横滚；新版收敛为「QC 入库质检」与「打包与出库」，销售可在抽屉内直接预览装箱参数与图片后确认通过。',
    finance: '<strong>改造对照：</strong>旧版 FinExCredit 底部堆叠 8 张表且四重滚动打架；新版按「应收/应付」双通道拆分独立金额列，供应商收款账户与发票上传一屏直显。'
  };

  function createSeedState() {
    return {
      completedSteps: {},
      exchangeRate: { usdToRmb: 6.8187, rmbToUsd: 0.1479, updatedAt: '2026-12-09' },

      customers: [
        {
          id: 'CUS-1001',
          name: 'Apex Microelectronics Ltd.',
          country: 'SG',
          curr: 'USD',
          payTerm: 'NET 30',
          creditLimit: 50000,
          creditAvail: 38500,
          owner: 'H-ACAN',
          status: 'Active',
          addr: '18 Tai Seng Street, Singapore',
          contacts: [
            { id: 'CC-1', name: 'Evelyn Tan', title: 'Procurement Mgr', phone: '+65 6789 2211', email: 'evelyn@apexmicro.sg' }
          ]
        },
        {
          id: 'CUS-1002',
          name: '智芯精密工业有限公司',
          country: 'CN',
          curr: 'RMB',
          payTerm: 'TT IN ADV',
          creditLimit: 200000,
          creditAvail: 200000,
          owner: 'H-ACAN',
          status: 'AwaitApv',
          addr: '深圳市南山区高新南一道 12 号',
          contacts: [
            { id: 'CC-2', name: '林志远', title: '供应链总监', phone: '13800138800', email: 'linzy@zhixin-ind.cn' }
          ]
        },
        {
          id: 'CUS-1003',
          name: '星耀汽车电子科技',
          country: 'CN',
          curr: 'USD',
          payTerm: 'COD',
          creditLimit: 30000,
          creditAvail: 30000,
          owner: 'HB-LISA',
          status: 'Draft',
          addr: '上海市浦东新区张江路 88 号',
          contacts: []
        }
      ],

      vendors: [
        {
          id: '251000000175',
          name: '吨吨科技有限公司',
          country: 'CN',
          curr: 'USD',
          payTerm: 'TT IN ADV',
          owner: 'H-ACAN',
          status: 'Active',
          addr: '深圳市福田区华强北路赛格广场 1802',
          contacts: [
            { id: 'VC-1', name: '陈老板', title: '大客户经理', phone: '13923456789', email: 'chen@dundun-semi.com' }
          ],
          accounts: [
            { id: 'VA-1', acctName: '吨吨科技有限公司', acctNo: '12345678963', curr: 'USD', bankName: '华夏银行', branch: '华夏银行深圳支行', swift: 'HXBKCNBJXXX', status: 'Normal' }
          ]
        },
        {
          id: '251000000176',
          name: 'ST代理商（鹏城微芯）',
          country: 'HK',
          curr: 'USD',
          payTerm: 'NET 15',
          owner: 'H-ACAN',
          status: 'AwaitApv',
          addr: '九龙观塘开源道 62 号骆驼漆大厦',
          contacts: [],
          accounts: []
        },
        {
          id: '251000000177',
          name: '金三胖电子',
          country: 'CN',
          curr: 'RMB',
          payTerm: 'TT IN ADV',
          owner: 'HB-LISA',
          status: 'Active',
          addr: '深圳市宝安区新安街道',
          contacts: [
            { id: 'VC-2', name: '王经理', title: '销售代表', phone: '13611112222', email: 'wang@jsp-ic.cn' }
          ],
          accounts: [
            { id: 'VA-2', acctName: '金三胖电子有限公司', acctNo: '6225880012349988', curr: 'RMB', bankName: '招商银行', branch: '深圳车公庙支行', swift: 'CMBCCNBS', status: 'Normal' }
          ]
        }
      ],

      cpos: [
        {
          id: '131000000027',
          customerId: 'CUS-1001',
          customerName: 'Apex Microelectronics Ltd.',
          cusPO: 'APX-PO-20261209',
          curr: 'USD',
          payTerm: 'NET 30',
          owner: 'H-ACAN',
          salesAssignee: 'H-ACAN',
          status: 'Escalated',
          assignedToSales: true,
          shippedQtyTotal: 0,
          createdAt: '2026-12-08',
          items: [
            { id: 'CI-1', mpn: 'STM32F407VGT6', mfg: 'ST', dc: '2634+', coo: 'CN', qty: 500, up: 4.2, assignedQty: 500, shippedQty: 0 },
            { id: 'CI-2', mpn: 'UCC27517DBVR', mfg: 'TI', dc: '2628+', coo: 'MY', qty: 1000, up: 0.65, assignedQty: 0, shippedQty: 0 }
          ]
        },
        {
          id: '131000000028',
          customerId: 'CUS-1001',
          customerName: 'Apex Microelectronics Ltd.',
          cusPO: 'APX-PO-20261210',
          curr: 'USD',
          payTerm: 'NET 30',
          owner: 'H-ACAN',
          salesAssignee: '',
          status: 'Open',
          assignedToSales: false,
          shippedQtyTotal: 0,
          createdAt: '2026-12-09',
          items: [
            { id: 'CI-3', mpn: 'TPS54302DDCR', mfg: 'TI', dc: '2630+', coo: 'PH', qty: 2000, up: 0.85, assignedQty: 0, shippedQty: 0 }
          ]
        }
      ],

      // 待采购分配的需求池（来自已升级/已分配的 CPO Item，尚未分配给供应商）
      pendingDemands: [
        {
          id: 'DM-101',
          cpoId: '131000000027',
          cpoItemId: 'CI-2',
          customerName: 'Apex Microelectronics Ltd.',
          mpn: 'UCC27517DBVR',
          mfg: 'TI',
          dc: '2628+',
          coo: 'MY',
          qty: 1000,
          cpoUp: 0.65,
          curr: 'USD',
          assignedVendorId: ''
        }
      ],

      vpos: [
        {
          id: '231000000046',
          vendorId: '251000000175',
          vendorName: '吨吨科技有限公司',
          curr: 'USD',
          wh: '深圳仓 (SZ-WH)',
          owner: 'H-ACAN',
          status: 'Escalated',
          createdAt: '2026-12-08',
          items: [
            {
              id: 'VI-1',
              cpoId: '131000000027',
              mpn: 'STM32F407VGT6',
              mfg: 'ST',
              dc: '2634+',
              coo: 'CN',
              qty: 500,
              up: 3.1,
              receivedQty: 0,
              iirCreated: false
            }
          ]
        },
        {
          id: '231000000013',
          vendorId: '251000000177',
          vendorName: '金三胖电子',
          curr: 'RMB',
          wh: '香港仓 (HK-WH)',
          owner: 'H-ACAN',
          status: 'AwaitApv',
          createdAt: '2026-12-09',
          items: [
            {
              id: 'VI-2',
              cpoId: '131000000027',
              mpn: 'ATMEGA328P-AU',
              mfg: 'MICROCHIP',
              dc: '2619+',
              coo: 'TH',
              qty: 300,
              up: 14.5,
              receivedQty: 0,
              iirCreated: false
            }
          ]
        }
      ],

      // 仓储 QC 入库预报与库存
      qcInbounds: [
        {
          id: 'IIR-9001',
          vpoId: '231000000046',
          vpoItemId: 'VI-1',
          vendorName: '吨吨科技有限公司',
          mpn: 'LM358DR',
          mfg: 'TI',
          dc: '2632+',
          coo: 'CN',
          expectQty: 1200,
          passQty: 0,
          loc: '',
          trackNo: 'SF1498827761',
          status: 'PendingQC',
          qcResult: ''
        }
      ],

      // 仓储出库打包与发货
      deliveries: [
        {
          id: 'DEL-6001',
          cpoId: '131000000027',
          customerName: 'Apex Microelectronics Ltd.',
          mpn: 'STM32F407VGT6',
          mfg: 'ST',
          qty: 500,
          wh: 'SZ-A01',
          status: 'PendingPack', // PendingPack -> AwaitSalesPreview -> ReadyToShip -> Shipped
          cartons: 0,
          gw: 0,
          nw: 0,
          dim: '',
          photos: [],
          salesApprovedBy: '',
          trackNo: '',
          bookingNo: '',
          shipDate: ''
        },
        {
          id: 'DEL-6002',
          cpoId: '131000000027',
          customerName: 'Apex Microelectronics Ltd.',
          mpn: 'ADS1115IDGSR',
          mfg: 'TI',
          qty: 400,
          wh: 'SZ-B03',
          status: 'AwaitSalesPreview',
          cartons: 2,
          gw: 6.4,
          nw: 5.8,
          dim: '36×28×22',
          photos: ['外箱标签照_01.jpg', '防潮真空包装照_02.jpg'],
          salesApprovedBy: '',
          trackNo: '',
          bookingNo: '',
          shipDate: ''
        }
      ],

      // 财务应收（客户）
      finInList: [
        {
          id: 'FIN-IN-301',
          cpoId: '131000000027',
          customerId: 'CUS-1001',
          customerName: 'Apex Microelectronics Ltd.',
          curr: 'USD',
          totalAmt: 2750,
          prepayAmt: 500,
          receivedAmt: 500,
          invoiceNo: '',
          invoiceAmt: 0,
          status: 'AwaitRec', // AwaitPrepay / AwaitRec / Settled
          records: [
            { type: '预收款', amt: 500, date: '2026-12-08', bank: 'HSBC HK USD', ref: 'SLIP-20261208-01' }
          ]
        }
      ],

      // 财务应付（供应商）
      finExList: [
        {
          id: '811000000031',
          vpoId: '231000000046',
          vendorId: '251000000175',
          vendorName: '吨吨科技有限公司',
          curr: 'USD',
          totalAmt: 1550,
          prepayAmt: 0,
          paidAmt: 0,
          invoiceNo: '',
          invoiceAmt: 0,
          invoiceFile: '',
          status: 'AwaitPrepay', // AwaitPrepay -> Prepaid -> Paid -> Closed
          records: []
        }
      ],

      // 邮件中心下单需求联动池
      mailOrders: [
        {
          id: 'MAIL-20261209-01',
          subject: '[PO 下单] Re: Quotation for STM32F407VGT6 & TPS54302DDCR - Urgent',
          senderName: 'Evelyn Tan',
          senderEmail: 'evelyn@apexmicro.sg',
          receivedAt: '2026-12-09 10:42',
          customerName: 'Apex Microelectronics Ltd.',
          matchedCustomerId: 'CUS-1001',
          cusPO: 'APX-PO-20261209-M01',
          curr: 'USD',
          payTerm: 'NET 30',
          attachment: 'APX-PO-20261209-M01.pdf',
          summary: '客户邮件确认接受报价并附正式 PO 附件，要求本周安排出货，原装正品 DC 2636+。',
          items: [
            { mpn: 'STM32F407VGT6', mfg: 'ST', dc: '2636+', coo: 'CN', qty: 800, up: 4.15 },
            { mpn: 'TPS54302DDCR', mfg: 'TI', dc: '2634+', coo: 'PH', qty: 1500, up: 0.82 }
          ],
          status: 'PendingConvert', // PendingConvert -> Converted
          convertedCpoId: '',
          syncedAt: ''
        }
      ]
    };
  }

  var Store = {
    state: null,

    load: function () {
      try {
        var raw = global.localStorage ? global.localStorage.getItem(STORAGE_KEY) : null;
        if (raw) {
          this.state = JSON.parse(raw);
          if (!this.state || !this.state.customers) {
            this.state = createSeedState();
          } else if (!this.state.mailOrders) {
            this.state.mailOrders = createSeedState().mailOrders;
            this.save();
          }
        } else {
          this.state = createSeedState();
        }
      } catch (e) {
        this.state = createSeedState();
      }
      return this.state;
    },

    save: function () {
      try {
        if (global.localStorage) {
          global.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
        }
      } catch (e) {
        // 忽略本地存储受限错误
      }
    },

    reset: function () {
      this.state = createSeedState();
      this.save();
      return this.state;
    },

    markStep: function (stepKey) {
      if (!this.state.completedSteps) {
        this.state.completedSteps = {};
      }
      this.state.completedSteps[stepKey] = true;
      this.save();
    }
  };

  global.ERPData = {
    CHECKLIST_GROUPS: CHECKLIST_GROUPS,
    COMPARE_NOTES: COMPARE_NOTES
  };
  global.ERPStore = Store;
})(window);
