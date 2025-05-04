const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const fs = require('fs').promises; // Folosim varianta cu promises pentru operații asincrone
const app = express();
app.use(cookieParser());
const port = 6789;


//utilizatori pentru autentificare tema2 Lab11
const utilizatori={
    "admin":"1234",
    "ioana":"parola1",
    "simina":"parola2"
};
// directorul 'views' va conține fișierele .ejs (html + js executat la server)
app.set('view engine', 'ejs');

// suport pentru layout-uri - implicit fișierul care reprezintă template-ul site-ului
app.use(expressLayouts);

// directorul 'public' va conține toate resursele accesibile direct de către client
app.use(express.static('public'));

// parsarea datelor din formulare
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// ruta principală
//app.get('/', (req, res) => res.send('Hello World'));
//ruta catre index

app.get('/',(req,res)=>{
    res.render('index')
})

//ruta catre pagina de autentificare
app.get('/autentificare',(req,res)=>
{
    const mesajEroare=req.cookies.mesajEroare || null;
    res.render('autentificare',{mesajEroare});
})


// ruta pentru chestionar - varianta asincronă
app.get('/chestionar', async (req, res) => {
    try {
        // Citim întrebările din JSON folosind metoda asincronă cu await
        const rawdata = await fs.readFile('intrebari.json', 'utf8');  // await aici este esențial pentru asincron
        const intrebari = JSON.parse(rawdata);
        
        // Trimitem întrebările către view
        res.render('chestionar', {
            title: "Chestionar despre Componente PC",
            intrebari: intrebari 
        });
    } catch (error) {
        console.error('Eroare la citirea fișierului JSON:', error);
        res.status(500).send('Eroare la încărcarea chestionarului');
    }
});


//procesarea autentificarii->verificare-autentificare
app.post('/verificare-autentificare', (req,res) =>{
    //verificarea numelui de utilizator
    console.log(req.body);
    const {utilizator,parola}=req.body;

    if(utilizatori[utilizator] && utilizatori[utilizator]===parola)
    {
        res.cookie('utilizator',utilizator);
        //redirectionare catre pagina principala
        res.redirect('/');
    }
    else{
        res.cookie('mesajEroare','Utilizator sau parola gresite!');
        res.redirect('/autentificare');
    }
    
    //res.send("Cererea a fost primita, Consola!!!");
   // res.send("Felicitări! V-ați autentificat cu succes! Verificați consola.")
})
// procesarea formularului - varianta asincronă
app.post('/rezultat-chestionar', async (req, res) => {
    try {
        // Afișăm răspunsurile pentru debugging
        const raspunsuriUtilizator = req.body;

        // Citim întrebările cu răspunsurile corecte folosind metoda asincronă cu await
        const rawdata = await fs.readFile('intrebari.json', 'utf8');  // await aici este esențial pentru asincron
        const intrebari = JSON.parse(rawdata);
        
        // Calculăm răspunsurile corecte
        let numarRaspunsuriCorecte = 0;

        // Verificăm răspunsul fiecărei întrebări
        intrebari.forEach((intrebare, index) => {
            let raspunsU = raspunsuriUtilizator[`q${index}`];

            if (raspunsU !== undefined) {
                let raspunsCorect = intrebare.corect;
                if (parseInt(raspunsU) === raspunsCorect) {
                    numarRaspunsuriCorecte++;
                }
            }
        });

        // Calculăm procentajul
        const procentajCorect = Math.round((numarRaspunsuriCorecte / intrebari.length) * 100);

        // Trimitem rezultatele către view
        res.render('rezultat-chestionar', {
            title: 'Rezultate Chestionar',
            numarRaspunsuriCorecte: numarRaspunsuriCorecte,
            totalIntrebari: intrebari.length,
            procentajCorect: procentajCorect
        });
    } catch (error) {
        console.error('Eroare la procesarea rezultatelor:', error);
        res.status(500).send('Eroare la procesarea rezultatelor chestionarului');
    }
});

app.listen(port, () => console.log(`Serverul rulează la adresa http://localhost:${port}/`));