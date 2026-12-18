<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import logo from './assets/logo.png'

type Pagina = 'inicio' | 'configuracoes'
type Modo = 'microsoft' | 'offline'

interface StatusServidor {
  online: boolean
  jogadores: number
  maximo: number
  endereco: string
}

interface Atualizacao {
  estado: 'baixando' | 'pronta'
  versao: string
  progresso?: number
}

interface Launcher {
  jogar(opcoes: { ram: number; modo: Modo; nome?: string }): Promise<void>
  aoMudarStatus(avisar: (texto: string) => void): void
  statusServidor(): Promise<StatusServidor>
  versao(): Promise<string>
  aoMudarAtualizacao(avisar: (dados: Atualizacao) => void): void
  estadoAtualizacao(): Promise<Atualizacao | null>
  instalarAtualizacao(): Promise<void>
}

const launcher = (window as unknown as { launcher: Launcher }).launcher

const OPCOES_RAM = [2, 4, 6, 8, 10, 12]

function lerSalvo(chave: string): string | null {
  try { return localStorage.getItem(chave) } catch { return null }
}
function gravar(chave: string, valor: string) {
  try { localStorage.setItem(chave, valor) } catch { /* sem armazenamento: só não lembra da próxima vez */ }
}

const pagina = ref<Pagina>('inicio')
const versao = ref('')
const atualizacao = ref<Atualizacao | null>(null)
launcher.aoMudarAtualizacao((dados) => (atualizacao.value = dados))

// Preferências (lembradas entre uma abertura e outra)
const ramSalva = Number(lerSalvo('methanoia:ram'))
const ram = ref(OPCOES_RAM.includes(ramSalva) ? ramSalva : 6)
watch(ram, (valor) => gravar('methanoia:ram', String(valor)))
const nomeOffline = ref(lerSalvo('methanoia:nome') ?? '')

// Status do servidor
const servidor = ref<StatusServidor | null>(null)
let relogio: number | undefined

async function atualizarServidor() {
  try {
    servidor.value = await launcher.statusServidor()
  } catch {
    servidor.value = { online: false, jogadores: 0, maximo: 0, endereco: servidor.value?.endereco ?? '' }
  }
}

const estado = computed<'verificando' | 'online' | 'offline'>(() => {
  if (!servidor.value) return 'verificando'
  return servidor.value.online ? 'online' : 'offline'
})
const tituloServidor = computed(
  () => ({ verificando: 'Verificando o servidor', online: 'Servidor online', offline: 'Servidor offline' })[estado.value],
)
const detalheServidor = computed(() => {
  const s = servidor.value
  if (!s) return 'Aguarde um instante'
  if (!s.online) return 'Sem resposta. Vamos tentar de novo em instantes.'
  if (s.maximo > 0) return `${s.jogadores} de ${s.maximo} jogadores`
  return `${s.jogadores} ${s.jogadores === 1 ? 'jogador' : 'jogadores'}`
})

const copiado = ref(false)
async function copiarEndereco() {
  if (!servidor.value?.endereco) return
  try {
    await navigator.clipboard.writeText(servidor.value.endereco)
    copiado.value = true
    window.setTimeout(() => (copiado.value = false), 2000)
  } catch { /* área de transferência indisponível */ }
}

// Jogar
const jogando = ref(false)
const status = ref('')
const erro = ref('')
const loginAberto = ref(false)
const erroNome = ref('')
launcher.aoMudarStatus((texto: string) => (status.value = texto))

async function iniciar(modo: Modo) {
  if (jogando.value) return

  if (modo === 'offline') {
    const nome = nomeOffline.value.trim()
    if (!/^[A-Za-z0-9_]{3,16}$/.test(nome)) {
      erroNome.value = 'Use de 3 a 16 letras, números ou _.'
      return
    }
    gravar('methanoia:nome', nome)
  }

  erroNome.value = ''
  erro.value = ''
  loginAberto.value = false
  jogando.value = true
  status.value = 'Preparando...'
  try {
    await launcher.jogar({
      ram: ram.value,
      modo,
      nome: modo === 'offline' ? nomeOffline.value.trim() : undefined,
    })
  } catch (falha) {
    const texto = falha instanceof Error ? falha.message : String(falha)
    erro.value = texto.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  } finally {
    jogando.value = false
  }
}

function aoTecla(evento: KeyboardEvent) {
  if (evento.key === 'Escape') loginAberto.value = false
}

onMounted(() => {
  atualizarServidor()
  relogio = window.setInterval(atualizarServidor, 30000)
  window.addEventListener('keydown', aoTecla)
  launcher.versao().then((v) => (versao.value = v)).catch(() => {})
  launcher.estadoAtualizacao().then((dados) => { if (dados) atualizacao.value = dados }).catch(() => {})
})
onUnmounted(() => {
  window.clearInterval(relogio)
  window.removeEventListener('keydown', aoTecla)
})
</script>

<template>
  <div class="app">
    <aside class="lateral">
      <div class="marca">
        <img :src="logo" alt="" width="48" height="48" />
        <span>METHANOIA</span>
      </div>

      <nav class="menu" aria-label="Menu principal">
        <button :class="{ ativo: pagina === 'inicio' }" :aria-current="pagina === 'inicio' ? 'page' : undefined" @click="pagina = 'inicio'">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>
          Início
        </button>
        <button :class="{ ativo: pagina === 'configuracoes' }" :aria-current="pagina === 'configuracoes' ? 'page' : undefined" @click="pagina = 'configuracoes'">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>
          Configurações
        </button>
      </nav>

      <div v-if="atualizacao" class="atualizacao" role="status">
        <template v-if="atualizacao.estado === 'baixando'">
          <span>Baixando a versão {{ atualizacao.versao }}</span>
          <div class="barra"><i :style="{ width: (atualizacao.progresso ?? 0) + '%' }"></i></div>
        </template>
        <template v-else>
          <span>A versão {{ atualizacao.versao }} está pronta.</span>
          <button class="botao botao-secundario cheio" @click="launcher.instalarAtualizacao()">Reiniciar e atualizar</button>
        </template>
      </div>

      <span v-if="versao" class="versao">Versão {{ versao }}</span>
    </aside>

    <main class="principal">
      <section v-if="pagina === 'inicio'" class="inicio">
        <img class="arte" :src="logo" alt="" />

        <div class="conteudo">
          <h1>METHANOIA</h1>
          <p class="jogo">Minecraft 1.20.1 com Forge</p>

          <div class="servidor" :class="estado" role="status">
            <div class="estado-linha">
              <span class="ponto" aria-hidden="true"></span>
              <div>
                <strong>{{ tituloServidor }}</strong>
                <span>{{ detalheServidor }}</span>
              </div>
            </div>
            <div v-if="servidor?.endereco" class="endereco-linha">
              <span class="endereco">{{ servidor.endereco }}</span>
              <button class="copiar" @click="copiarEndereco">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a1 1 0 0 1 1-1h10" /></svg>
                {{ copiado ? 'Copiado' : 'Copiar' }}
              </button>
            </div>
          </div>

          <button class="botao botao-principal jogar" :disabled="jogando" @click="loginAberto = true">
            <svg v-if="!jogando" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
            <span v-else class="carregando" aria-hidden="true"></span>
            {{ jogando ? 'Iniciando...' : 'Jogar' }}
          </button>

          <p v-if="jogando" class="andamento" role="status">{{ status }}</p>
          <p v-if="erro" class="erro" role="alert">{{ erro }}</p>
        </div>
      </section>

      <section v-else class="pagina">
        <h1>Configurações</h1>

        <div class="opcao">
          <div>
            <h2>Memória RAM</h2>
            <p>Quanto da memória do computador o Minecraft pode usar. Este modpack roda melhor com 6 GB ou mais.</p>
          </div>
          <div class="segmentos" role="radiogroup" aria-label="Memória RAM">
            <button
              v-for="valor in OPCOES_RAM"
              :key="valor"
              role="radio"
              :aria-checked="ram === valor"
              :class="{ ativo: ram === valor }"
              @click="ram = valor"
            >
              {{ valor }} GB
            </button>
          </div>
        </div>

        <div class="opcao">
          <div>
            <h2>Versão do jogo</h2>
            <p>Definida pelo servidor. Não é possível alterar.</p>
          </div>
          <span class="valor">Minecraft 1.20.1, Forge 47.4.10</span>
        </div>
      </section>
    </main>

    <div v-if="loginAberto" class="fundo-modal" @click.self="loginAberto = false">
      <section class="modal" role="dialog" aria-modal="true" aria-labelledby="titulo-login">
        <button class="fechar" aria-label="Fechar" @click="loginAberto = false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>

        <h2 id="titulo-login">Como deseja entrar?</h2>
        <p class="modal-texto">Escolha como iniciar o Minecraft. Você pode trocar na próxima vez.</p>

        <button class="botao botao-principal cheio" @click="iniciar('microsoft')">Entrar com Microsoft</button>
        <p class="dica">Use sua conta oficial do Minecraft Java.</p>

        <div class="separador"><span>ou</span></div>

        <label for="nome-offline">Nome do jogador</label>
        <input
          id="nome-offline"
          v-model="nomeOffline"
          maxlength="16"
          autocomplete="off"
          placeholder="Ex.: Steve"
          :aria-invalid="!!erroNome"
          @input="erroNome = ''"
          @keyup.enter="iniciar('offline')"
        />
        <p v-if="erroNome" class="erro-campo" role="alert">{{ erroNome }}</p>
        <button class="botao botao-secundario cheio" @click="iniciar('offline')">Jogar offline</button>

        <p class="aviso">
          O modo offline não verifica a propriedade do Minecraft. Só entra em servidores que aceitam jogadores sem autenticação.
        </p>
      </section>
    </div>
  </div>
</template>
