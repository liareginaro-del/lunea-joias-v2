import { useState } from 'react';
import { ChevronDown, Instagram, Mail, MessageCircle } from 'lucide-react';
import { buildWhatsAppUrl, type PublicSettings } from '../lib/storefront';
import { MoonStarMark } from './BrandMark';

interface InstitutionalPageProps {
  slug: string;
  settings: PublicSettings;
  onNavigate: (path: string) => void;
}

const FAQS = [
  {
    q: 'As peças são em prata 925?',
    a: 'Sim, trabalhamos com joias em prata 925 e peças em prata 925 banhada a ouro 18k. O material confirmado de cada peça é exibido diretamente na página individual do produto.',
  },
  {
    q: 'Quais são as formas de pagamento aceitas?',
    a: 'Atualmente priorizamos o pagamento por PIX, sem comissão de plataforma. Quando configurado pela loja, o cartão de crédito também poderá ser exibido no checkout com transparência sobre eventuais taxas da operadora.',
  },
  {
    q: 'Preciso criar uma conta para fazer um pedido?',
    a: 'Não. Você pode finalizar sua compra como visitante apenas preenchendo os dados de entrega e contato. Criar uma conta é opcional e facilita acompanhar o histórico de pedidos e salvar endereços.',
  },
  {
    q: 'Como funciona o cálculo de frete e o rastreamento?',
    a: 'O cálculo automático de frete funciona assim que o token do Melhor Envio/Correios é configurado. Após a postagem do pedido, o código de rastreamento é cadastrado no painel administrativo e disponibilizado na sua área de pedidos.',
  },
  {
    q: 'Como cuidar da minha joia em prata 925?',
    a: 'Evite contato direto com perfumes, cremes, água do mar e piscina. Guarde cada peça separadamente em local seco e limpe suavemente com uma flanela seca própria para prata.',
  },
];

export function InstitutionalPage({ slug, settings, onNavigate }: InstitutionalPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const whatsappUrl = buildWhatsAppUrl(
    settings.whatsappNumber,
    'Olá! Estou no site da Lunéa Joias e gostaria de atendimento.',
  );
  const igUrl = settings.instagramHandle
    ? `https://instagram.com/${settings.instagramHandle.replace(/^@/, '')}`
    : null;

  const renderContent = () => {
    switch (slug) {
      case 'quem-somos':
        return (
          <div className="space-y-6">
            <h1 className="font-serif text-4xl sm:text-5xl font-medium text-[#242321]">
              {settings.aboutTitle || 'Muito além de uma joia.'}
            </h1>
            <p className="text-[16px] leading-[1.8] text-[#4F4B45]">
              {settings.aboutBody}
            </p>
            <p className="text-[15px] leading-[1.8] text-[#4F4B45]">
              A <strong>Lunéa Joias</strong> nasceu com o propósito de oferecer peças delicadas, sofisticadas e acessíveis em prata 925 e prata 925 banhada a ouro 18k. Cada pedido é conferido manualmente e enviado com embalagem especial para proporcionar uma experiência acolhedora do primeiro clique até abrir a caixinha.
            </p>
            <p className="text-sm text-[#68645D]">
              Nota de transparência: dados empresariais como CNPJ ou endereço comercial não são exibidos até que sejam formalmente informados pelo responsável pela loja.
            </p>
          </div>
        );

      case 'contato':
        return (
          <div className="space-y-8">
            <div>
              <h1 className="font-serif text-4xl sm:text-5xl font-medium text-[#242321]">
                Atendimento Lunéa
              </h1>
              <p className="mt-3 text-[15px] leading-relaxed text-[#4F4B45]">
                Fale conosco para tirar dúvidas sobre tamanhos, cuidados, pedidos ou disponibilidade de peças.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="border border-[#E5DFD5] bg-white p-6 space-y-3">
                <MessageCircle className="h-5 w-5 text-[#2A7E82]" strokeWidth={1.6} />
                <h2 className="font-serif text-2xl font-medium text-[#242321]">WhatsApp</h2>
                <p className="text-xs text-[#68645D] leading-relaxed">
                  {whatsappUrl
                    ? 'Atendimento rápido e personalizado diretamente pelo WhatsApp.'
                    : 'O número de WhatsApp ainda não foi cadastrado no painel administrativo.'}
                </p>
                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 bg-[#2A7E82] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#21666A]"
                  >
                    Chamar no WhatsApp
                  </a>
                )}
              </div>

              <div className="border border-[#E5DFD5] bg-white p-6 space-y-3">
                <Instagram className="h-5 w-5 text-[#A68B5B]" strokeWidth={1.6} />
                <h2 className="font-serif text-2xl font-medium text-[#242321]">Instagram</h2>
                <p className="text-xs text-[#68645D] leading-relaxed">
                  Acompanhe novidades, lançamentos e inspirações de combinações.
                </p>
                {igUrl ? (
                  <a
                    href={igUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 border border-[#242321] px-5 py-2.5 text-xs font-medium text-[#242321] hover:bg-[#242321] hover:text-white"
                  >
                    @{settings.instagramHandle.replace(/^@/, '')}
                  </a>
                ) : (
                  <p className="text-xs text-[#68645D]">Perfil configurável no painel admin.</p>
                )}
              </div>
            </div>

            {settings.contactEmail && (
              <div className="flex items-center gap-2.5 text-sm text-[#4F4B45]">
                <Mail className="h-4 w-4 text-[#2A7E82]" />
                <span>E-mail de contato: {settings.contactEmail}</span>
              </div>
            )}
          </div>
        );

      case 'perguntas-frequentes':
        return (
          <div className="space-y-6">
            <h1 className="font-serif text-4xl sm:text-5xl font-medium text-[#242321]">
              Perguntas frequentes
            </h1>
            <div className="divide-y divide-[#E5DFD5] border-y border-[#E5DFD5]">
              {FAQS.map((item, idx) => (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    className="flex w-full items-center justify-between py-4 text-left font-medium text-sm text-[#242321]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#68645D] shrink-0 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {openFaq === idx && (
                    <p className="pb-4 text-sm leading-relaxed text-[#68645D]">{item.a}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        );

      case 'politica-privacidade':
        return (
          <div className="space-y-5 text-[15px] leading-[1.8] text-[#4F4B45]">
            <h1 className="font-serif text-4xl sm:text-5xl font-medium text-[#242321]">
              Política de privacidade (LGPD)
            </h1>
            <p>
              A Lunéa Joias respeita a sua privacidade e trata os dados pessoais coletados em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).
            </p>
            <h2 className="font-serif text-2xl text-[#242321] pt-2">Dados coletados</h2>
            <p>
              Coletamos apenas informações necessárias para processar pedidos, realizar entregas e atender você: nome completo, e-mail, telefone/WhatsApp, endereço de entrega e, quando estritamente necessário, CPF para emissão de etiqueta ou nota fiscal.
            </p>
            <h2 className="font-serif text-2xl text-[#242321] pt-2">Armazenamento e segurança</h2>
            <p>
              Senhas são armazenadas com criptografia forte (scrypt com sal individual). Dados de sessão administrativa e de clientes são validados no servidor e não ficam expostos no código público da loja.
            </p>
            <h2 className="font-serif text-2xl text-[#242321] pt-2">Seus direitos</h2>
            <p>
              Você pode solicitar acesso, correção ou exclusão dos seus dados pessoais e cancelar o recebimento de novidades a qualquer momento pelos canais oficiais de atendimento da loja.
            </p>
          </div>
        );

      case 'politica-trocas':
        return (
          <div className="space-y-5 text-[15px] leading-[1.8] text-[#4F4B45]">
            <h1 className="font-serif text-4xl sm:text-5xl font-medium text-[#242321]">
              Política de troca e devolução
            </h1>
            <p>
              Em respeito ao Código de Defesa do Consumidor (art. 49), compras realizadas pela internet possuem direito de arrependimento em até 7 dias corridos após o recebimento do pedido.
            </p>
            <p>
              A peça deve ser devolvida sem sinais de uso, acompanhada de todos os itens recebidos e da embalagem original. Para solicitar troca ou devolução, entre em contato pelos canais oficiais informando o código do pedido.
            </p>
          </div>
        );

      case 'politica-envio':
        return (
          <div className="space-y-5 text-[15px] leading-[1.8] text-[#4F4B45]">
            <h1 className="font-serif text-4xl sm:text-5xl font-medium text-[#242321]">
              Política de envio e entrega
            </h1>
            <p>
              O envio é realizado após a confirmação do pagamento do pedido. Os valores e prazos de frete exibidos no site são obtidos exclusivamente quando a integração com Melhor Envio/Correios está ativa e configurada.
            </p>
            <p>
              Enquanto a integração automática não estiver configurada, o cálculo é informado como indisponível no site e o envio é combinado diretamente com o comprador. Assim que postado, o código de rastreamento fica disponível na área do cliente.
            </p>
          </div>
        );

      case 'cuidados-prata-925':
        return (
          <div className="space-y-5 text-[15px] leading-[1.8] text-[#4F4B45]">
            <h1 className="font-serif text-4xl sm:text-5xl font-medium text-[#242321]">
              Cuidados com a prata 925 e ouro 18k
            </h1>
            <p>
              A oxidação é um processo natural da prata 925 ao entrar em contato com o ar, umidade, suor ou produtos químicos. Com cuidados simples, suas peças mantêm o brilho por muito tempo:
            </p>
            <ul className="list-disc pl-6 space-y-2 text-sm">
              <li>Evite aplicar perfumes, cremes, protetor solar ou sprays diretamente sobre a joia.</li>
              <li>Retire antes de entrar no mar, piscina, banho quente ou ao praticar exercícios físicos intensos.</li>
              <li>Guarde cada peça individualmente em local seco e protegido da luz excessiva.</li>
              <li>Para limpar, utilize flanela seca própria para prata ou água morna com sabão neutro, secando completamente logo após.</li>
              <li>Em peças de prata 925 banhada a ouro 18k, não utilize produtos abrasivos nem líquidos limpa-prata.</li>
            </ul>
          </div>
        );

      case 'termos-uso':
      default:
        return (
          <div className="space-y-5 text-[15px] leading-[1.8] text-[#4F4B45]">
            <h1 className="font-serif text-4xl sm:text-5xl font-medium text-[#242321]">
              Termos de uso
            </h1>
            <p>
              Ao navegar e realizar pedidos na Lunéa Joias, você concorda em fornecer informações verdadeiras e atualizadas para entrega e contato.
            </p>
            <p>
              As fotografias buscam representar fielmente cada peça, podendo haver pequenas variações naturais de luminosidade conforme a tela utilizada. Os pedidos ficam reservados após a confirmação de pagamento e estão sujeitos à disponibilidade de estoque.
            </p>
          </div>
        );
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8 py-14">
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-10">
        <aside className="space-y-2 text-sm border-b lg:border-b-0 lg:border-r border-[#E5DFD5] pb-6 lg:pb-0 lg:pr-6">
          <div className="flex items-center gap-2 mb-4 text-xs font-medium tracking-[0.12em] text-[#A68B5B]">
            <MoonStarMark className="h-4 w-4" />
            <span>Institucional</span>
          </div>
          {[
            { slug: 'quem-somos', label: 'Quem somos' },
            { slug: 'contato', label: 'Contato' },
            { slug: 'perguntas-frequentes', label: 'Perguntas frequentes' },
            { slug: 'cuidados-prata-925', label: 'Cuidados com a prata 925' },
            { slug: 'politica-privacidade', label: 'Política de privacidade' },
            { slug: 'politica-trocas', label: 'Troca e devolução' },
            { slug: 'politica-envio', label: 'Envio e entrega' },
            { slug: 'termos-uso', label: 'Termos de uso' },
          ].map((item) => (
            <button
              key={item.slug}
              type="button"
              onClick={() => onNavigate(`/pagina/${item.slug}`)}
              className={`block w-full text-left py-1.5 transition-colors ${
                slug === item.slug ? 'font-medium text-[#2A7E82]' : 'text-[#68645D] hover:text-[#242321]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </aside>

        <article className="max-w-2xl">{renderContent()}</article>
      </div>
    </div>
  );
}
