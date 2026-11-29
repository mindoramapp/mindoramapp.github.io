// Template catalog for the gallery: what each starting point is and where it is listed.
import type { MapLayout } from "@/lib/layout";
import type { TemplateId } from "@/store/maps";

export type Category = "destaques" | "estudo" | "ideias" | "organizar" | "formato";

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: "destaques", label: "Destaques" },
  { id: "estudo", label: "Estudo e provas" },
  { id: "ideias", label: "Ideias" },
  { id: "organizar", label: "Organizar e planejar" },
  { id: "formato", label: "Formato do mapa" },
];

export interface TemplateEntry {
  key: string;
  template: TemplateId;
  layout?: MapLayout;
  title: string;
  description: string;
  categories: Category[];
}

export const TEMPLATE_ENTRIES: TemplateEntry[] = [
  {
    key: "study",
    template: "study",
    title: "Mapa de estudo",
    description:
      "Conceitos, exemplos e pontos-chave de uma matéria, prontos para virar cartões de revisão antes da prova.",
    categories: ["destaques", "estudo"],
  },
  {
    key: "brainstorm",
    template: "brainstorm",
    title: "Chuva de ideias",
    description:
      "Contexto, problema, ideia principal, oportunidades e próximos passos em volta de um tema.",
    categories: ["destaques", "ideias"],
  },
  {
    key: "project",
    template: "project",
    title: "Plano de projeto",
    description:
      "Planejamento, execução e entrega, com tarefas em checklist para marcar ao concluir.",
    categories: ["destaques", "organizar"],
  },
  {
    key: "blank-both",
    template: "blank",
    layout: "both",
    title: "Em branco",
    description: "Só a ideia central. Os ramos crescem dos dois lados, como no papel.",
    categories: ["destaques", "formato"],
  },
  {
    key: "blank-right",
    template: "blank",
    layout: "right",
    title: "Em branco, um lado",
    description: "Os ramos saem só para a direita, bom para listas longas e roteiros.",
    categories: ["formato", "organizar"],
  },
  {
    key: "blank-down",
    template: "blank",
    layout: "down",
    title: "Organograma",
    description: "De cima para baixo, como uma hierarquia ou a estrutura de um trabalho.",
    categories: ["formato", "organizar"],
  },
];
