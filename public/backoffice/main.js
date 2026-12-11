import { iniciarApp } from '../compartido/sesion-ui.js';
iniciarApp({ raiz: document.getElementById('raiz'), app: 'backoffice', roles: ['gerente'], alEntrar: (s) => { document.getElementById('raiz').textContent = 'DENTRO ' + s.perfil.nombre; } });
