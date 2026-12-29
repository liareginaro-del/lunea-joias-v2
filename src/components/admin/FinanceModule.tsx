import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Download,
  FileText,
  LayoutDashboard,
  PieChart as PieChartIcon,
  Plus,
  Receipt,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  CashFlowCategory,
  CashFlowEntry,
  DistributionBucket,
  FinanceConfig,
  FinanceDashboardKPIs,
  FinancialExpense,
  FinancialExpenseCategory,
  OrderFinancialSnapshot,
  PaymentStatus,
  ProfitDistributionEntry,
} from '../../types';
import {
  CATEGORY_LABELS,
  ORDER_DELIVERY_LABELS,
  ORDER_PAYMENT_LABELS,
  ORDER_PAYMENT_METHOD_LABELS,
  apiRequest,
  formatBRL,
} from '../../lib/storefront';

interface FinanceModuleProps {
  adminToken: string;
}

type SubTab =
  | 'visao'
  | 'faturamento'
  | 'lucros'
  | 'despesas'
  | 'fluxo'
  | 'reservas'
  | 'relatorios'
  | 'assistente';

interface FinanceResponse {
  kpis: FinanceDashboardKPIs;
  orderFinancials: OrderFinancialSnapshot[];
  expenses: FinancialExpense[];
  expensesByCategory: Array<{ category: string; total: number }>;
  monthlySeries: Array<{ month: string; faturamento: number; lucro: number; despesas: number }>;
  cashFlow: Array<CashFlowEntry & { balanceAfter: number }>;
  bucketTotals: Record<DistributionBucket, { allocated: number; used: number; balance: number }>;
  profitDistributions: ProfitDistributionEntry[];
  financeConfig: FinanceConfig;
  products: Array<{ id: string; name: string; category: string }>;
}

const EXPENSE_LABELS: Record<FinancialExpenseCategory, string> = {
  marketing: 'Marketing',
  publicidade: 'Publicidade',
  reposicao_materiais: 'Reposição de materiais',
  frete: 'Fretes',
  servicos: 'Serviços',
  compras_extraordinarias: 'Compras extraordinárias',
  outras: 'Outras despesas',
};

const BUCKET_LABELS: Record<DistributionBucket, string> = {
  restock: 'Reposição de estoque',
  reserve: 'Reserva financeira',
  investment: 'Investimentos na loja',
  personal: 'Retirada pessoal',
};

const AI_SUGGESTIONS = [
  'Quanto a Lunéa faturou neste mês?',
  'Quanto foi o lucro líquido?',
  'Qual produto apresentou maior margem?',
  'Quais produtos estão com preços abaixo do recomendado?',
  'Quanto tenho reservado para reposição?',
  'Quais foram minhas maiores despesas?',
];

export function FinanceModule({ adminToken }: FinanceModuleProps) {
  const [subTab, setSubTab] = useState<SubTab>('visao');
  const [data, setData] = useState<FinanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [period, setPeriod] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [productId, setProductId] = useState('all');
  const [category, setCategory] = useState('all');
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [paymentStatus, setPaymentStatus] = useState('all');

  // Expense form
  const [expForm, setExpForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    category: 'marketing' as FinancialExpenseCategory,
    description: '',
    value: '',
    notes: '',
  });

  // Distribution config draft
  const [distDraft, setDistDraft] = useState({
    restockPercent: 50,
    reservePercent: 25,
    investmentPercent: 15,
    personalWithdrawalPercent: 10,
  });
  const [initialCashDraft, setInitialCashDraft] = useState('0');

  // Reserve usage / allocation form
  const [distEntryForm, setDistEntryForm] = useState({
    type: 'usage' as 'allocation' | 'usage',
    bucket: 'restock' as DistributionBucket,
    amount: '',
    description: '',
    date: new Date().toISOString().slice(0, 10),
  });

  // Manual cash flow entry
  const [cfForm, setCfForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    kind: 'inflow' as 'inflow' | 'outflow',
    category: 'aporte' as CashFlowCategory,
    description: '',
    amount: '',
    notes: '',
  });

  // Order financial edit draft
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [orderDraft, setOrderDraft] = useState({
    paymentStatus: 'paid' as PaymentStatus,
    amountPaid: '',
    amountRefunded: '',
    shippingSubsidized: '0',
    additionalOrderExpenses: '0',
  });

  // AI Assistant state
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiHistory, setAiHistory] = useState<Array<{ role: 'user' | 'assistant'; text: string; error?: boolean }>>([]);
  const [aiLoading, setAiLoading] = useState(false);

  const flash = (type: 'ok' | 'err', text: string) => {
    setMsg({ type, text });
    window.setTimeout(() => setMsg(null), 4500);
  };

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('period', period);
      if (period === 'custom' && startDate) qs.set('startDate', startDate);
      if (period === 'custom' && endDate) qs.set('endDate', endDate);
      if (productId !== 'all') qs.set('productId', productId);
      if (category !== 'all') qs.set('category', category);
      if (paymentMethod !== 'all') qs.set('paymentMethod', paymentMethod);
      if (paymentStatus !== 'all') qs.set('paymentStatus', paymentStatus);

      const res = await apiRequest<FinanceResponse>(`/api/admin/finance/dashboard?${qs.toString()}`, {}, adminToken);
      setData(res);
      setDistDraft(res.financeConfig.distribution);
      setInitialCashDraft(String(res.financeConfig.initialCashBalance));
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao carregar módulo financeiro.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, period, startDate, endDate, productId, category, paymentMethod, paymentStatus]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleAddExpense = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(
        '/api/admin/finance/expenses',
        { method: 'POST', body: JSON.stringify({ ...expForm, value: Number(expForm.value) || 0 }) },
        adminToken,
      );
      setExpForm({ date: new Date().toISOString().slice(0, 10), category: 'marketing', description: '', value: '', notes: '' });
      flash('ok', 'Despesa registrada.');
      await loadDashboard();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao registrar despesa.');
    }
  };

  const handleSaveFinanceConfig = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(
        '/api/admin/finance/config',
        {
          method: 'PUT',
          body: JSON.stringify({
            initialCashBalance: Number(initialCashDraft) || 0,
            distribution: distDraft,
          }),
        },
        adminToken,
      );
      flash('ok', 'Configurações financeiras salvas.');
      await loadDashboard();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao salvar configuração.');
    }
  };

  const handleAutoAllocate = async () => {
    try {
      const res = await apiRequest<{ distributedTotal: number }>(
        '/api/admin/finance/distributions',
        { method: 'POST', body: JSON.stringify({ autoAllocatePeriod: period, periodLabel: `Período: ${period}` }) },
        adminToken,
      );
      flash('ok', `Lucro líquido positivo de ${formatBRL(res.distributedTotal)} distribuído nas reservas.`);
      await loadDashboard();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao distribuir lucro.');
    }
  };

  const handleSaveDistEntry = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(
        '/api/admin/finance/distributions',
        { method: 'POST', body: JSON.stringify({ ...distEntryForm, amount: Number(distEntryForm.amount) || 0 }) },
        adminToken,
      );
      setDistEntryForm({ type: 'usage', bucket: 'restock', amount: '', description: '', date: new Date().toISOString().slice(0, 10) });
      flash('ok', 'Movimentação de reserva registrada.');
      await loadDashboard();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao registrar movimentação.');
    }
  };

  const handleAddManualCashFlow = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(
        '/api/admin/finance/cashflow',
        { method: 'POST', body: JSON.stringify({ ...cfForm, amount: Number(cfForm.amount) || 0 }) },
        adminToken,
      );
      setCfForm({ date: new Date().toISOString().slice(0, 10), kind: 'inflow', category: 'aporte', description: '', amount: '', notes: '' });
      flash('ok', 'Movimentação manual adicionada ao fluxo de caixa.');
      await loadDashboard();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao registrar movimentação.');
    }
  };

  const handleSaveOrderFinance = async (orderId: string) => {
    try {
      await apiRequest(
        `/api/admin/finance/orders/${orderId}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            paymentStatus: orderDraft.paymentStatus,
            amountPaid: orderDraft.amountPaid === '' ? undefined : Number(orderDraft.amountPaid),
            amountRefunded: orderDraft.amountRefunded === '' ? undefined : Number(orderDraft.amountRefunded),
            shippingSubsidized: Number(orderDraft.shippingSubsidized) || 0,
            additionalOrderExpenses: Number(orderDraft.additionalOrderExpenses) || 0,
          }),
        },
        adminToken,
      );
      setEditingOrderId(null);
      flash('ok', 'Registro financeiro do pedido atualizado.');
      await loadDashboard();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Erro ao atualizar pedido.');
    }
  };

  const handleAskAI = async (promptText?: string) => {
    const q = (promptText ?? aiQuestion).trim();
    if (!q || aiLoading) return;
    setAiQuestion('');
    setAiHistory((prev) => [...prev, { role: 'user', text: q }]);
    setAiLoading(true);
    try {
      const res = await apiRequest<{ answer: string }>(
        '/api/admin/finance/ai-assistant',
        { method: 'POST', body: JSON.stringify({ question: q }) },
        adminToken,
      );
      setAiHistory((prev) => [...prev, { role: 'assistant', text: res.answer }]);
    } catch (err) {
      setAiHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Não foi possível consultar o assistente agora.',
          error: true,
        },
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const header = [
      'Pedido',
      'Data',
      'Cliente',
      'Entrega',
      'Pagamento',
      'Status',
      'Faturamento Liq',
      'Custo Produto',
      'Embalagem Incorporada',
      'Embalagem Real',
      'Variacao Embalagem',
      'Taxas',
      'Frete Subsidiado',
      'Lucro Bruto',
      'Lucro Liquido',
      'Pago',
      'Pendente',
      'Estornado',
    ];
    const rows = data.orderFinancials.map((s) => [
      s.orderCode,
      s.orderDate.slice(0, 10),
      `"${s.customerName.replace(/"/g, '""')}"`,
      ORDER_DELIVERY_LABELS[s.deliveryMethod],
      ORDER_PAYMENT_METHOD_LABELS[s.paymentMethod] || s.paymentMethod,
      ORDER_PAYMENT_LABELS[s.paymentStatus],
      s.revenueNetSales.toFixed(2),
      s.totalProductCost.toFixed(2),
      s.packagingEmbeddedTotal.toFixed(2),
      s.packagingActualTotal.toFixed(2),
      s.packagingVariance.toFixed(2),
      s.paymentFeeAmount.toFixed(2),
      s.shippingSubsidized.toFixed(2),
      s.grossProfit.toFixed(2),
      s.netProfit.toFixed(2),
      s.amountPaid.toFixed(2),
      s.amountPending.toFixed(2),
      s.amountRefunded.toFixed(2),
    ]);
    const csv = [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lunea-financeiro-${period}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) {
    return <p className="text-sm text-[#68645D] py-10">Carregando módulo financeiro...</p>;
  }
  if (!data) return null;

  const k = data.kpis;
  const distSum =
    Number(distDraft.restockPercent) +
    Number(distDraft.reservePercent) +
    Number(distDraft.investmentPercent) +
    Number(distDraft.personalWithdrawalPercent);

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5DFD5] pb-4">
        {[
          { id: 'visao', label: 'Visão geral', icon: LayoutDashboard },
          { id: 'faturamento', label: 'Faturamento & pagamentos', icon: Receipt },
          { id: 'lucros', label: 'Lucros & distribuição', icon: PieChartIcon },
          { id: 'despesas', label: 'Despesas', icon: ArrowDownCircle },
          { id: 'fluxo', label: 'Fluxo de caixa', icon: TrendingUp },
          { id: 'reservas', label: 'Investimentos & reservas', icon: Wallet },
          { id: 'relatorios', label: 'Relatórios', icon: FileText },
          { id: 'assistente', label: 'Assistente IA', icon: Sparkles },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id as SubTab)}
              className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors ${
                subTab === item.id
                  ? 'border-[#2A7E82] bg-[#EAF3F3] text-[#21666A]'
                  : 'border-[#E5DFD5] bg-white text-[#68645D] hover:text-[#242321]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Shared Filters (hidden on AI tab for clarity) */}
      {subTab !== 'assistente' && (
        <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-4 flex flex-wrap items-end gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-[#68645D] mb-1">Período</label>
            <select value={period} onChange={(e) => setPeriod(e.target.value)} className="border border-[#E5DFD5] bg-white px-2.5 py-1.5">
              <option value="all">Todo o período</option>
              <option value="day">Hoje</option>
              <option value="week">Últimos 7 dias</option>
              <option value="month">Este mês</option>
              <option value="year">Este ano</option>
              <option value="custom">Personalizado</option>
            </select>
          </div>
          {period === 'custom' && (
            <>
              <div>
                <label className="block text-[11px] text-[#68645D] mb-1">De</label>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="border border-[#E5DFD5] bg-white px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block text-[11px] text-[#68645D] mb-1">Até</label>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="border border-[#E5DFD5] bg-white px-2.5 py-1.5" />
              </div>
            </>
          )}
          <div>
            <label className="block text-[11px] text-[#68645D] mb-1">Produto</label>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className="border border-[#E5DFD5] bg-white px-2.5 py-1.5">
              <option value="all">Todos</option>
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-[#68645D] mb-1">Categoria</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="border border-[#E5DFD5] bg-white px-2.5 py-1.5">
              <option value="all">Todas</option>
              {Object.entries(CATEGORY_LABELS).filter(([key]) => !['novidades', 'ouro-18k'].includes(key)).map(([key, val]) => (
                <option key={key} value={key}>{val}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-[#68645D] mb-1">Pagamento</label>
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="border border-[#E5DFD5] bg-white px-2.5 py-1.5">
              <option value="all">Todos</option>
              <option value="pix">PIX</option>
              <option value="cash">Dinheiro</option>
              <option value="credit_card_manual">Cartão de crédito</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-[#68645D] mb-1">Status</label>
            <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)} className="border border-[#E5DFD5] bg-white px-2.5 py-1.5">
              <option value="all">Todos</option>
              {Object.entries(ORDER_PAYMENT_LABELS).map(([key, val]) => (
                <option key={key} value={key}>{val}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {msg && (
        <div
          className={`border px-4 py-2.5 text-xs font-medium ${
            msg.type === 'ok'
              ? 'border-[#2A7E82]/30 bg-[#EAF3F3] text-[#21666A]'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* ---------------- VISÃO GERAL ---------------- */}
      {subTab === 'visao' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            {[
              { label: 'Faturamento (período)', val: formatBRL(k.totalRevenue), sub: `Mês atual: ${formatBRL(k.monthlyRevenue)}` },
              { label: 'Valores recebidos (caixa)', val: formatBRL(k.receivedRevenue), sub: `Pendentes: ${formatBRL(k.pendingRevenue)}` },
              { label: 'Lucro bruto', val: formatBRL(k.grossProfit), sub: `CMV: ${formatBRL(k.costOfGoodsSold)}` },
              { label: 'Lucro líquido estimado', val: formatBRL(k.netProfit), sub: `Despesas: ${formatBRL(k.operationalExpenses)}`, highlight: true },
              { label: 'Saldo em caixa real', val: formatBRL(k.cashBalance), sub: `Livre: ${formatBRL(k.freeCashBalance)}` },
              { label: 'Valores reservados', val: formatBRL(k.reservedCommittedTotal), sub: 'Recursos comprometidos' },
              { label: 'Investimentos realizados', val: formatBRL(k.investmentsMadeTotal), sub: `Retiradas: ${formatBRL(k.personalWithdrawalsTotal)}` },
              { label: 'Taxas & frete subsidiado', val: formatBRL(k.paymentFeesTotal + k.shippingSubsidizedTotal), sub: `Embalagem var.: ${formatBRL(k.packagingVariance)}` },
            ].map((card) => (
              <div
                key={card.label}
                className={`border p-4 ${card.highlight ? 'border-[#2A7E82]/40 bg-[#EAF3F3]/45' : 'border-[#E5DFD5] bg-white'}`}
              >
                <p className="text-[11px] text-[#68645D]">{card.label}</p>
                <p className={`font-serif text-2xl sm:text-3xl font-medium mt-1 ${card.highlight ? 'text-[#21666A]' : 'text-[#242321]'}`}>
                  {card.val}
                </p>
                <p className="text-[11px] text-[#68645D] mt-1">{card.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="border border-[#E5DFD5] bg-white p-6">
              <h3 className="font-serif text-2xl font-medium text-[#242321] mb-4">Faturamento, lucro e despesas</h3>
              {data.monthlySeries.length === 0 ? (
                <p className="text-xs text-[#68645D] py-16 text-center">Nenhum lançamento no período selecionado.</p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.monthlySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD5" />
                      <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#68645D' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#68645D' }} />
                      <Tooltip formatter={(value) => formatBRL(Number(value ?? 0))} />
                      <Bar dataKey="faturamento" name="Faturamento" fill="#A68B5B" />
                      <Bar dataKey="lucro" name="Lucro líquido" fill="#2A7E82" />
                      <Bar dataKey="despesas" name="Despesas" fill="#9E5650" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="border border-[#E5DFD5] bg-white p-6 space-y-3 text-xs tabular-nums">
              <h3 className="font-serif text-2xl font-medium text-[#242321]">Análise de embalagem (sem duplicidade)</h3>
              <p className="text-[#68645D] leading-relaxed">
                A embalagem média já compõe o CMV das peças vendidas e não é lançada novamente como despesa integral. A variação mostra a diferença real entre o custo previsto na precificação e o efetivamente gasto.
              </p>
              <div className="divide-y divide-[#E5DFD5]">
                <div className="flex justify-between py-2.5">
                  <span className="text-[#68645D]">Embalagem incorporada (prevista)</span>
                  <span className="font-medium">{formatBRL(k.packagingEmbeddedTotal)}</span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-[#68645D]">Embalagem efetivamente utilizada</span>
                  <span className="font-medium">{formatBRL(k.packagingActualTotal)}</span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-[#68645D]">Diferença (real − prevista)</span>
                  <span className={k.packagingVariance > 0 ? 'text-[#A68B5B] font-medium' : 'text-[#21666A] font-medium'}>
                    {k.packagingVariance > 0 ? '+' : ''}{formatBRL(k.packagingVariance)}
                  </span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-[#68645D]">Custo direto dos produtos (aquisição)</span>
                  <span>{formatBRL(k.productDirectCost)}</span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-[#68645D]">Estornos registrados</span>
                  <span className="text-red-700">{formatBRL(k.refundedTotal)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- FATURAMENTO & PAGAMENTOS ---------------- */}
      {subTab === 'faturamento' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
            <div className="border border-[#E5DFD5] bg-white p-4">
              <p className="text-[#68645D]">Realizados (faturamento)</p>
              <p className="font-serif text-2xl mt-0.5">{formatBRL(k.totalRevenue)}</p>
              <p className="text-[11px] text-[#68645D]">{k.ordersCount} pedidos</p>
            </div>
            <div className="border border-[#E5DFD5] bg-white p-4">
              <p className="text-[#68645D]">Recebidos (confirmados)</p>
              <p className="font-serif text-2xl text-[#21666A] mt-0.5">{formatBRL(k.receivedRevenue)}</p>
              <p className="text-[11px] text-[#68645D]">{k.paidOrdersCount} pagos · {k.partialOrdersCount} parciais</p>
            </div>
            <div className="border border-[#E5DFD5] bg-white p-4">
              <p className="text-[#68645D]">Pendentes a receber</p>
              <p className="font-serif text-2xl text-[#A68B5B] mt-0.5">{formatBRL(k.pendingRevenue)}</p>
              <p className="text-[11px] text-[#68645D]">{k.pendingOrdersCount} aguardando</p>
            </div>
            <div className="border border-[#E5DFD5] bg-white p-4">
              <p className="text-[#68645D]">Cancelados & estornados</p>
              <p className="font-serif text-2xl text-red-700 mt-0.5">{formatBRL(k.refundedTotal + k.cancelledTotal)}</p>
              <p className="text-[11px] text-[#68645D]">{k.cancelledOrdersCount} canc. · {k.refundedOrdersCount} est.</p>
            </div>
          </div>

          <div className="overflow-x-auto border border-[#E5DFD5] bg-white">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-[#F3EFE8] border-b border-[#E5DFD5]">
                <tr>
                  <th className="p-3 font-medium">Pedido</th>
                  <th className="p-3 font-medium">Data</th>
                  <th className="p-3 font-medium">Entrega / Pagto.</th>
                  <th className="p-3 font-medium">Status</th>
                  <th className="p-3 font-medium text-right">Venda líq.</th>
                  <th className="p-3 font-medium text-right">Custo + emb.</th>
                  <th className="p-3 font-medium text-right">Lucro líq.</th>
                  <th className="p-3 font-medium text-right">Pago / Pend.</th>
                  <th className="p-3 font-medium text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {data.orderFinancials.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-[#68645D]">Nenhum pedido encontrado com os filtros atuais.</td>
                  </tr>
                ) : (
                  data.orderFinancials.map((s) => (
                    <tr key={s.orderId}>
                      <td className="p-3 font-medium">{s.orderCode}<div className="text-[11px] text-[#68645D] font-normal">{s.customerName}</div></td>
                      <td className="p-3 text-[#68645D]">{new Date(s.orderDate).toLocaleDateString('pt-BR')}</td>
                      <td className="p-3">{ORDER_DELIVERY_LABELS[s.deliveryMethod]}<div className="text-[11px] text-[#68645D]">{ORDER_PAYMENT_METHOD_LABELS[s.paymentMethod]}</div></td>
                      <td className="p-3">{ORDER_PAYMENT_LABELS[s.paymentStatus]}</td>
                      <td className="p-3 text-right">{formatBRL(s.revenueNetSales)}</td>
                      <td className="p-3 text-right">{formatBRL(s.totalProductCost + s.packagingEmbeddedTotal)}</td>
                      <td className={`p-3 text-right font-medium ${s.netProfit < 0 ? 'text-red-700' : 'text-[#21666A]'}`}>{formatBRL(s.netProfit)}</td>
                      <td className="p-3 text-right">{formatBRL(s.amountPaid)}<div className="text-[11px] text-[#68645D]">pend: {formatBRL(s.amountPending)}</div></td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOrderId(editingOrderId === s.orderId ? null : s.orderId);
                            setOrderDraft({
                              paymentStatus: s.paymentStatus,
                              amountPaid: String(s.amountPaid),
                              amountRefunded: String(s.amountRefunded),
                              shippingSubsidized: String(s.shippingSubsidized),
                              additionalOrderExpenses: String(s.additionalOrderExpenses),
                            });
                          }}
                          className="text-[#2A7E82] underline"
                        >
                          Ajustar
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {editingOrderId && (
            <div className="border border-[#2A7E82]/40 bg-[#FAF8F4] p-5 space-y-3 text-xs">
              <p className="font-medium text-[#242321]">Ajustar recebimento, estorno ou custos extras do pedido selecionado</p>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block mb-1">Status pagamento</label>
                  <select value={orderDraft.paymentStatus} onChange={(e) => setOrderDraft({ ...orderDraft, paymentStatus: e.target.value as PaymentStatus })} className="w-full border border-[#E5DFD5] bg-white px-2.5 py-1.5">
                    {Object.entries(ORDER_PAYMENT_LABELS).map(([key, val]) => (
                      <option key={key} value={key}>{val}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block mb-1">Valor pago (parcial)</label>
                  <input type="number" step="0.01" min="0" value={orderDraft.amountPaid} onChange={(e) => setOrderDraft({ ...orderDraft, amountPaid: e.target.value })} className="w-full border border-[#E5DFD5] bg-white px-2.5 py-1.5 tabular-nums" />
                </div>
                <div>
                  <label className="block mb-1">Valor estornado</label>
                  <input type="number" step="0.01" min="0" value={orderDraft.amountRefunded} onChange={(e) => setOrderDraft({ ...orderDraft, amountRefunded: e.target.value })} className="w-full border border-[#E5DFD5] bg-white px-2.5 py-1.5 tabular-nums" />
                </div>
                <div>
                  <label className="block mb-1">Frete subsidiado</label>
                  <input type="number" step="0.01" min="0" value={orderDraft.shippingSubsidized} onChange={(e) => setOrderDraft({ ...orderDraft, shippingSubsidized: e.target.value })} className="w-full border border-[#E5DFD5] bg-white px-2.5 py-1.5 tabular-nums" />
                </div>
                <div>
                  <label className="block mb-1">Desp. extras venda</label>
                  <input type="number" step="0.01" min="0" value={orderDraft.additionalOrderExpenses} onChange={(e) => setOrderDraft({ ...orderDraft, additionalOrderExpenses: e.target.value })} className="w-full border border-[#E5DFD5] bg-white px-2.5 py-1.5 tabular-nums" />
                </div>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => handleSaveOrderFinance(editingOrderId)} className="bg-[#2A7E82] px-4 py-2 text-white font-medium hover:bg-[#21666A]">
                  Salvar ajuste
                </button>
                <button type="button" onClick={() => setEditingOrderId(null)} className="border border-[#E5DFD5] bg-white px-4 py-2">
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------------- LUCROS & DISTRIBUIÇÃO ---------------- */}
      {subTab === 'lucros' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr] gap-6">
            <form onSubmit={handleSaveFinanceConfig} className="border border-[#E5DFD5] bg-white p-6 space-y-4 text-xs">
              <h3 className="font-serif text-2xl font-medium text-[#242321]">Percentuais de distribuição do lucro líquido</h3>
              <p className="text-[#68645D]">A distribuição ocorre somente sobre o lucro líquido positivo, nunca sobre o faturamento bruto.</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 font-medium">Reposição de estoque (%)</label>
                  <input type="number" step="0.1" min="0" max="100" value={distDraft.restockPercent} onChange={(e) => setDistDraft({ ...distDraft, restockPercent: Number(e.target.value) })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Reserva financeira (%)</label>
                  <input type="number" step="0.1" min="0" max="100" value={distDraft.reservePercent} onChange={(e) => setDistDraft({ ...distDraft, reservePercent: Number(e.target.value) })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Investimentos na loja (%)</label>
                  <input type="number" step="0.1" min="0" max="100" value={distDraft.investmentPercent} onChange={(e) => setDistDraft({ ...distDraft, investmentPercent: Number(e.target.value) })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Retirada pessoal (%)</label>
                  <input type="number" step="0.1" min="0" max="100" value={distDraft.personalWithdrawalPercent} onChange={(e) => setDistDraft({ ...distDraft, personalWithdrawalPercent: Number(e.target.value) })} className="w-full border border-[#E5DFD5] px-3 py-2 tabular-nums" />
                </div>
              </div>
              <p className={`font-medium ${Math.abs(distSum - 100) < 0.01 ? 'text-[#21666A]' : 'text-red-700'}`}>
                Total: {distSum.toFixed(1)}% {Math.abs(distSum - 100) < 0.01 ? '(válido)' : '(precisa somar 100%)'}
              </p>
              <button type="submit" className="bg-[#242321] px-5 py-2 text-white font-medium hover:bg-[#2A7E82]">
                Salvar percentuais
              </button>
            </form>

            <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-6 space-y-4 text-xs tabular-nums">
              <h3 className="font-serif text-2xl font-medium text-[#242321]">Simulação do período selecionado</h3>
              <p className="text-[#68645D]">
                Lucro líquido disponível para distribuição: <strong className="text-[#242321]">{formatBRL(k.projectedDistribution.baseProfit)}</strong>
              </p>
              <div className="divide-y divide-[#E5DFD5]">
                <div className="flex justify-between py-2"><span>Reposição de estoque</span><span className="font-medium">{formatBRL(k.projectedDistribution.restock)}</span></div>
                <div className="flex justify-between py-2"><span>Reserva financeira</span><span className="font-medium">{formatBRL(k.projectedDistribution.reserve)}</span></div>
                <div className="flex justify-between py-2"><span>Investimentos na loja</span><span className="font-medium">{formatBRL(k.projectedDistribution.investment)}</span></div>
                <div className="flex justify-between py-2"><span>Retirada pessoal</span><span className="font-medium">{formatBRL(k.projectedDistribution.personal)}</span></div>
              </div>
              <button
                type="button"
                disabled={k.projectedDistribution.baseProfit <= 0}
                onClick={handleAutoAllocate}
                className="w-full bg-[#2A7E82] py-2.5 text-white font-medium hover:bg-[#21666A] disabled:opacity-50"
              >
                Confirmar distribuição automática deste lucro
              </button>
            </div>
          </div>

          {/* Accumulated history */}
          <div className="overflow-x-auto border border-[#E5DFD5] bg-white">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-[#F3EFE8] border-b border-[#E5DFD5]">
                <tr>
                  <th className="p-3 font-medium">Data</th>
                  <th className="p-3 font-medium">Tipo</th>
                  <th className="p-3 font-medium">Categoria</th>
                  <th className="p-3 font-medium">Descrição</th>
                  <th className="p-3 font-medium text-right">Valor</th>
                  <th className="p-3 font-medium text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {data.profitDistributions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-[#68645D]">Nenhuma distribuição ou utilização registrada ainda.</td>
                  </tr>
                ) : (
                  data.profitDistributions.map((d) => (
                    <tr key={d.id}>
                      <td className="p-3">{d.date}</td>
                      <td className="p-3">{d.type === 'allocation' ? 'Reserva' : 'Utilização'}</td>
                      <td className="p-3">{BUCKET_LABELS[d.bucket]}</td>
                      <td className="p-3 text-[#68645D]">{d.description}</td>
                      <td className={`p-3 text-right font-medium ${d.type === 'allocation' ? 'text-[#21666A]' : 'text-[#A68B5B]'}`}>
                        {d.type === 'allocation' ? '+' : '-'}{formatBRL(d.amount)}
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/admin/finance/distributions/${d.id}`, { method: 'DELETE' }, adminToken);
                            await loadDashboard();
                          }}
                          className="text-[#68645D] hover:text-red-700"
                          aria-label="Excluir registro"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- DESPESAS ---------------- */}
      {subTab === 'despesas' && (
        <div className="space-y-6">
          <form onSubmit={handleAddExpense} className="border border-[#E5DFD5] bg-white p-6 space-y-4 text-xs">
            <h3 className="font-serif text-2xl font-medium text-[#242321] flex items-center gap-2">
              <Plus className="h-4 w-4 text-[#2A7E82]" />
              Lançar despesa operacional
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input required type="date" value={expForm.date} onChange={(e) => setExpForm({ ...expForm, date: e.target.value })} className="border border-[#E5DFD5] px-3 py-2" />
              <select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value as FinancialExpenseCategory })} className="border border-[#E5DFD5] bg-white px-3 py-2">
                {Object.entries(EXPENSE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <input required placeholder="Descrição *" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} className="lg:col-span-2 border border-[#E5DFD5] px-3 py-2" />
              <input required type="number" step="0.01" min="0.01" placeholder="Valor (R$) *" value={expForm.value} onChange={(e) => setExpForm({ ...expForm, value: e.target.value })} className="border border-[#E5DFD5] px-3 py-2 tabular-nums" />
              <input placeholder="Observações (opcional)" value={expForm.notes} onChange={(e) => setExpForm({ ...expForm, notes: e.target.value })} className="sm:col-span-2 lg:col-span-4 border border-[#E5DFD5] px-3 py-2" />
              <button type="submit" className="bg-[#2A7E82] text-white font-medium py-2 hover:bg-[#21666A]">
                Registrar despesa
              </button>
            </div>
          </form>

          <div className="overflow-x-auto border border-[#E5DFD5] bg-white">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-[#F3EFE8] border-b border-[#E5DFD5]">
                <tr>
                  <th className="p-3 font-medium">Data</th>
                  <th className="p-3 font-medium">Categoria</th>
                  <th className="p-3 font-medium">Descrição</th>
                  <th className="p-3 font-medium">Obs.</th>
                  <th className="p-3 font-medium text-right">Valor</th>
                  <th className="p-3 font-medium text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {data.expenses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-[#68645D]">Nenhuma despesa cadastrada neste período.</td>
                  </tr>
                ) : (
                  data.expenses.map((e) => (
                    <tr key={e.id}>
                      <td className="p-3">{e.date}</td>
                      <td className="p-3">{EXPENSE_LABELS[e.category]}</td>
                      <td className="p-3 font-medium">{e.description}</td>
                      <td className="p-3 text-[#68645D]">{e.notes || '—'}</td>
                      <td className="p-3 text-right text-red-700 font-medium">{formatBRL(e.value)}</td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/admin/finance/expenses/${e.id}`, { method: 'DELETE' }, adminToken);
                            await loadDashboard();
                          }}
                          className="text-[#68645D] hover:text-red-700"
                          aria-label="Excluir despesa"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- FLUXO DE CAIXA ---------------- */}
      {subTab === 'fluxo' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs tabular-nums">
            <div className="border border-[#E5DFD5] bg-white p-4">
              <p className="text-[#68645D]">Saldo inicial</p>
              <form onSubmit={handleSaveFinanceConfig} className="flex gap-2 mt-1">
                <input type="number" step="0.01" value={initialCashDraft} onChange={(e) => setInitialCashDraft(e.target.value)} className="w-full border border-[#E5DFD5] px-2 py-1 text-sm" />
                <button type="submit" className="bg-[#242321] px-2.5 text-white text-[11px]">OK</button>
              </form>
            </div>
            <div className="border border-[#E5DFD5] bg-white p-4">
              <p className="text-[#68645D]">Saldo final realizado (banco)</p>
              <p className="font-serif text-2xl text-[#242321] mt-1">{formatBRL(k.cashBalance)}</p>
            </div>
            <div className="border border-[#E5DFD5] bg-white p-4">
              <p className="text-[#68645D]">Comprometido em reservas</p>
              <p className="font-serif text-2xl text-[#A68B5B] mt-1">{formatBRL(k.reservedCommittedTotal)}</p>
            </div>
            <div className="border border-[#2A7E82]/40 bg-[#EAF3F3] p-4">
              <p className="text-[#21666A] font-medium">Caixa livre disponível</p>
              <p className="font-serif text-2xl text-[#21666A] mt-1">{formatBRL(k.freeCashBalance)}</p>
            </div>
          </div>

          {data.cashFlow.length > 0 && (
            <div className="border border-[#E5DFD5] bg-white p-6">
              <h3 className="font-serif text-xl font-medium text-[#242321] mb-4">Evolução do saldo realizado</h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={[...data.cashFlow].reverse()}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD5" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#68645D' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#68645D' }} />
                    <Tooltip formatter={(value) => formatBRL(Number(value ?? 0))} />
                    <Line type="monotone" dataKey="balanceAfter" name="Saldo" stroke="#2A7E82" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <form onSubmit={handleAddManualCashFlow} className="border border-[#E5DFD5] bg-white p-5 space-y-3 text-xs">
            <p className="font-medium text-[#242321]">Movimentação manual no fluxo de caixa</p>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
              <input required type="date" value={cfForm.date} onChange={(e) => setCfForm({ ...cfForm, date: e.target.value })} className="border border-[#E5DFD5] px-3 py-2" />
              <select value={cfForm.kind} onChange={(e) => setCfForm({ ...cfForm, kind: e.target.value as 'inflow' | 'outflow' })} className="border border-[#E5DFD5] bg-white px-3 py-2">
                <option value="inflow">Entrada</option>
                <option value="outflow">Saída</option>
              </select>
              <select value={cfForm.category} onChange={(e) => setCfForm({ ...cfForm, category: e.target.value as CashFlowCategory })} className="border border-[#E5DFD5] bg-white px-3 py-2">
                <option value="aporte">Aporte</option>
                <option value="venda_recebida">Venda recebida</option>
                <option value="despesa">Despesa</option>
                <option value="investimento">Investimento</option>
                <option value="reposicao_estoque">Reposição de estoque</option>
                <option value="retirada_pessoal">Retirada pessoal</option>
                <option value="outros">Outros</option>
              </select>
              <input required placeholder="Descrição *" value={cfForm.description} onChange={(e) => setCfForm({ ...cfForm, description: e.target.value })} className="sm:col-span-2 border border-[#E5DFD5] px-3 py-2" />
              <input required type="number" step="0.01" min="0.01" placeholder="Valor *" value={cfForm.amount} onChange={(e) => setCfForm({ ...cfForm, amount: e.target.value })} className="border border-[#E5DFD5] px-3 py-2 tabular-nums" />
            </div>
            <button type="submit" className="bg-[#2A7E82] px-5 py-2 text-white font-medium hover:bg-[#21666A]">
              Registrar movimentação
            </button>
          </form>

          <div className="overflow-x-auto border border-[#E5DFD5] bg-white">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-[#F3EFE8] border-b border-[#E5DFD5]">
                <tr>
                  <th className="p-3 font-medium">Data</th>
                  <th className="p-3 font-medium">Tipo</th>
                  <th className="p-3 font-medium">Descrição</th>
                  <th className="p-3 font-medium">Origem</th>
                  <th className="p-3 font-medium text-right">Valor</th>
                  <th className="p-3 font-medium text-right">Saldo após</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {data.cashFlow.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-[#68645D]">Nenhuma movimentação realizada no caixa até o momento.</td>
                  </tr>
                ) : (
                  data.cashFlow.map((c) => (
                    <tr key={c.id}>
                      <td className="p-3">{c.date}</td>
                      <td className="p-3">
                        <span className={`inline-flex items-center gap-1 font-medium ${c.kind === 'inflow' ? 'text-[#21666A]' : 'text-red-700'}`}>
                          {c.kind === 'inflow' ? <ArrowUpCircle className="h-3.5 w-3.5" /> : <ArrowDownCircle className="h-3.5 w-3.5" />}
                          {c.kind === 'inflow' ? 'Entrada' : 'Saída'}
                        </span>
                      </td>
                      <td className="p-3 font-medium">{c.description}</td>
                      <td className="p-3 text-[#68645D]">{c.sourceType}</td>
                      <td className={`p-3 text-right font-medium ${c.kind === 'inflow' ? 'text-[#21666A]' : 'text-red-700'}`}>
                        {c.kind === 'inflow' ? '+' : '-'}{formatBRL(c.amount)}
                      </td>
                      <td className="p-3 text-right">{formatBRL(c.balanceAfter)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- INVESTIMENTOS & RESERVAS ---------------- */}
      {subTab === 'reservas' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            {(['restock', 'reserve', 'investment', 'personal'] as DistributionBucket[]).map((bucket) => {
              const t = data.bucketTotals[bucket];
              return (
                <div key={bucket} className="border border-[#E5DFD5] bg-white p-5 space-y-2">
                  <p className="text-xs text-[#68645D]">{BUCKET_LABELS[bucket]}</p>
                  <p className="font-serif text-3xl text-[#242321]">{formatBRL(t.balance)}</p>
                  <p className="text-[11px] text-[#68645D]">
                    Reservado: {formatBRL(t.allocated)} · Utilizado: {formatBRL(t.used)}
                  </p>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleSaveDistEntry} className="border border-[#E5DFD5] bg-white p-6 space-y-4 text-xs">
            <h3 className="font-serif text-2xl font-medium text-[#242321]">Registrar reserva ou utilização de recurso</h3>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              <select value={distEntryForm.type} onChange={(e) => setDistEntryForm({ ...distEntryForm, type: e.target.value as 'allocation' | 'usage' })} className="border border-[#E5DFD5] bg-white px-3 py-2">
                <option value="usage">Utilização (saída)</option>
                <option value="allocation">Reserva (entrada)</option>
              </select>
              <select value={distEntryForm.bucket} onChange={(e) => setDistEntryForm({ ...distEntryForm, bucket: e.target.value as DistributionBucket })} className="border border-[#E5DFD5] bg-white px-3 py-2">
                {Object.entries(BUCKET_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <input required type="number" step="0.01" min="0.01" placeholder="Valor (R$)" value={distEntryForm.amount} onChange={(e) => setDistEntryForm({ ...distEntryForm, amount: e.target.value })} className="border border-[#E5DFD5] px-3 py-2 tabular-nums" />
              <input required type="date" value={distEntryForm.date} onChange={(e) => setDistEntryForm({ ...distEntryForm, date: e.target.value })} className="border border-[#E5DFD5] px-3 py-2" />
              <input required placeholder="Descrição *" value={distEntryForm.description} onChange={(e) => setDistEntryForm({ ...distEntryForm, description: e.target.value })} className="border border-[#E5DFD5] px-3 py-2" />
            </div>
            <button type="submit" className="bg-[#2A7E82] px-5 py-2 text-white font-medium hover:bg-[#21666A]">
              Registrar lançamento
            </button>
          </form>
        </div>
      )}

      {/* ---------------- RELATÓRIOS ---------------- */}
      {subTab === 'relatorios' && (
        <div className="border border-[#E5DFD5] bg-white p-6 space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-serif text-2xl font-medium text-[#242321]">Relatório consolidado</h3>
              <p className="text-[#68645D]">Exporte todos os pedidos e snapshots financeiros do período filtrado em formato CSV compatível com Excel/Google Sheets.</p>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 bg-[#2A7E82] px-5 py-2.5 text-white font-medium hover:bg-[#21666A]"
            >
              <Download className="h-4 w-4" />
              Baixar relatório CSV
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-[#E5DFD5] pt-4 tabular-nums">
            <div><p className="text-[#68645D]">Pedidos analisados</p><p className="font-medium text-base">{k.ordersCount}</p></div>
            <div><p className="text-[#68645D]">Faturamento líquido</p><p className="font-medium text-base">{formatBRL(k.totalRevenue)}</p></div>
            <div><p className="text-[#68645D]">CMV (peças + emb.)</p><p className="font-medium text-base">{formatBRL(k.costOfGoodsSold)}</p></div>
            <div><p className="text-[#68645D]">Lucro líquido</p><p className="font-medium text-base text-[#21666A]">{formatBRL(k.netProfit)}</p></div>
          </div>
        </div>
      )}

      {/* ---------------- ASSISTENTE FINANCEIRO IA ---------------- */}
      {subTab === 'assistente' && (
        <div className="border border-[#E5DFD5] bg-white p-6 space-y-5">
          <div>
            <p className="text-[11px] font-medium tracking-[0.12em] text-[#A68B5B] uppercase">Inteligência artificial</p>
            <h3 className="font-serif text-3xl font-medium text-[#242321] flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#2A7E82]" />
              Assistente financeiro Lunéa Joias
            </h3>
            <p className="text-xs text-[#68645D] mt-1">
              Analisa em tempo real os pedidos, custos de embalagem, precificação, despesas e reservas cadastrados na sua loja.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {AI_SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => handleAskAI(s)}
                disabled={aiLoading}
                className="border border-[#E5DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs text-[#4F4B45] hover:border-[#2A7E82] hover:text-[#21666A] transition-colors disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>

          <div className="border border-[#E5DFD5] bg-[#FAF8F4] p-4 min-h-[260px] max-h-[460px] overflow-y-auto space-y-3 text-xs leading-relaxed">
            {aiHistory.length === 0 ? (
              <p className="text-[#68645D] text-center py-14">
                Faça uma pergunta abaixo ou clique em uma das sugestões acima para analisar os números reais da Lunéa Joias.
              </p>
            ) : (
              aiHistory.map((m, idx) => (
                <div
                  key={idx}
                  className={`p-3.5 whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#242321] text-[#FAF8F4] ml-auto max-w-[85%]'
                      : m.error
                        ? 'bg-red-50 border border-red-200 text-red-700 max-w-[92%]'
                        : 'bg-white border border-[#E5DFD5] text-[#242321] max-w-[92%]'
                  }`}
                >
                  {m.text}
                </div>
              ))
            )}
            {aiLoading && <p className="text-[#68645D] italic">Analisando os dados reais da loja...</p>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAskAI();
            }}
            className="flex gap-2"
          >
            <input
              value={aiQuestion}
              onChange={(e) => setAiQuestion(e.target.value)}
              placeholder="Ex: Qual produto gerou maior lucro em reais? Quanto posso investir em um novo pedido?"
              className="flex-1 border border-[#E5DFD5] px-4 py-2.5 text-xs focus:border-[#2A7E82] focus:outline-none"
            />
            <button
              type="submit"
              disabled={aiLoading || !aiQuestion.trim()}
              className="inline-flex items-center gap-1.5 bg-[#2A7E82] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#21666A] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Perguntar
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
