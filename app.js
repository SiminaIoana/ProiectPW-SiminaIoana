const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const bodyParser = require('body-parser');
const fs = require('fs');
const app = express();
const port = 6789;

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
app.get('/', (req, res) => res.send('Hello World'));

// ruta pentru chestionar
app.get('/chestionar', (req, res) => {
    // Citim întrebările din JSON
    const rawdata = fs.readFileSync('intrebari.json');
    const intrebari = JSON.parse(rawdata);
    
    // Trimitem întrebările către view
    res.render('chestionar', {
         title:"Chestionar despre Componente PC",
         intrebari: intrebari 
        });
});

// procesarea formularului
app.post('/rezultat-chestionar', (req, res) => {
    // Afișăm răspunsurile pentru debugging
    raspunsuriUtilizator=req.body;

    // Citim întrebările cu răspunsurile corecte
    const rawdata = fs.readFileSync('intrebari.json');
    const intrebari = JSON.parse(rawdata);
    
    //raspunsurile corecte
    let numarRaspunsuriCorecte=0;


    //verificam raspunsul fiecarei intrebari
    intrebari.forEach((intrebare,index)=>{
        let raspunsU=raspunsuriUtilizator[`q${index}`];

        if(raspunsU!==undefined)
        {
            let raspunsCorect=intrebare.corect;
            let isCorect=0;
            if(parseInt(raspunsU)===raspunsCorect)
            { 
                isCorect=1;
            }

            if(isCorect)
            {
                numarRaspunsuriCorecte++;
            }
        }
    })

    //procentaj
    const procentajCorect=Math.round((numarRaspunsuriCorecte/intrebari.length)*100);

    // Trimitem rezultatele către view
    res.render('rezultat-chestionar', {
        title: 'Rezultate Chestionar',
        numarRaspunsuriCorecte: numarRaspunsuriCorecte,
        totalIntrebari: intrebari.length,
        procentajCorect: procentajCorect
        
    });
});

app.listen(port, () => console.log(`Serverul rulează la adresa http://localhost:${port}/`));