/** Leads de exemplo — claramente rotulados, usados só para o primeiro contato. */
export interface DemoLead {
  id: string;
  name: string;
  business: string;
  tag: string;
  message: string;
}

export const DEMO_LEADS: DemoLead[] = [
  {
    id: 'demo-clinica',
    name: 'Clínica Exemplo',
    business: 'Clínica de fisioterapia',
    tag: 'Exemplo · clínica',
    message: 'Oi, quanto custa uma consulta? Vocês atendem hoje?',
  },
  {
    id: 'demo-solar',
    name: 'Solar Exemplo',
    business: 'Instalador de energia solar',
    tag: 'Exemplo · energia solar',
    message: 'Bom dia, queria um orçamento para instalar painéis no telhado.',
  },
  {
    id: 'demo-contabilidade',
    name: 'Contabilidade Exemplo',
    business: 'Escritório de contabilidade',
    tag: 'Exemplo · contabilidade',
    message: 'Preciso trocar de contador. Como vocês trabalham?',
  },
];
