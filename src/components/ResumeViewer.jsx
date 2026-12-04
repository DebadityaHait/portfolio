import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowSquareOut, DownloadSimple, Minus, Plus } from '@phosphor-icons/react';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import './ResumeViewer.css';
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

function Page({document, number, width, zoom, onError}) {
  const canvas = useRef(null), text = useRef(null), links = useRef(null);
  useEffect(() => {
    let stopped=false, renderTask, textTask;
    (async()=>{
      const page=await document.getPage(number); if(stopped)return;
      const natural=page.getViewport({scale:1}); const scale=Math.max(.1,width/natural.width)*zoom;
      const viewport=page.getViewport({scale}); const ratio=Math.min(window.devicePixelRatio||1,2);
      const el=canvas.current, layer=text.current, linkLayer=links.current; if(!el||!layer||!linkLayer)return;
      el.width=Math.floor(viewport.width*ratio);el.height=Math.floor(viewport.height*ratio);
      el.style.width=`${viewport.width}px`;el.style.height=`${viewport.height}px`;
      layer.replaceChildren();layer.style.width=`${viewport.width}px`;layer.style.height=`${viewport.height}px`;layer.style.setProperty('--total-scale-factor',viewport.scale);
      linkLayer.replaceChildren();
      renderTask=page.render({canvas:el,canvasContext:el.getContext('2d'),viewport,transform:ratio===1?null:[ratio,0,0,ratio,0,0]});
      textTask=new pdfjs.TextLayer({textContentSource:page.streamTextContent(),container:layer,viewport});
      const [, , annotations]=await Promise.all([renderTask.promise,textTask.render(),page.getAnnotations({intent:'display'})]);
      if(stopped)return;
      for(const annotation of annotations){
        if(annotation.subtype!=='Link'||!annotation.url||!Array.isArray(annotation.rect))continue;
        let url;try{url=new URL(annotation.url)}catch{continue}
        if(!['https:','http:','mailto:'].includes(url.protocol))continue;
        const [x1,y1]=viewport.convertToViewportPoint(annotation.rect[0],annotation.rect[1]);
        const [x2,y2]=viewport.convertToViewportPoint(annotation.rect[2],annotation.rect[3]);
        const link=globalThis.document.createElement('a');
        link.href=url.href;link.setAttribute('aria-label',`Open ${url.href}`);link.title=url.href;
        if(url.protocol!=='mailto:'){link.target='_blank';link.rel='noopener noreferrer'}
        Object.assign(link.style,{left:`${Math.min(x1,x2)}px`,top:`${Math.min(y1,y2)}px`,width:`${Math.abs(x2-x1)}px`,height:`${Math.abs(y2-y1)}px`});
        linkLayer.append(link);
      }
    })().catch(e=>{if(!stopped && e?.name!=='RenderingCancelledException')onError('This resume could not be displayed here. You can still open or download the PDF.')});
    return ()=>{stopped=true;renderTask?.cancel();textTask?.cancel()};
  },[document,number,width,zoom]);
  return <div className="resume-viewer-page" aria-label={`Page ${number}`}><canvas ref={canvas} aria-hidden="true"/><div ref={text} className="textLayer"/><div ref={links} className="resume-viewer-links"/></div>;
}
export default function ResumeViewer(){
  const [doc,setDoc]=useState(null),[error,setError]=useState(''),[zoom,setZoom]=useState(1),[width,setWidth]=useState(700);
  const frame=useRef(null),path=window.location.pathname.replace(/\/$/,'') || '/resume';
  useEffect(()=>{const node=frame.current;if(!node)return;const observer=new ResizeObserver(()=>setWidth(Math.max(240,Math.min(850,node.clientWidth-32))));observer.observe(node);return()=>observer.disconnect()},[]);
  useEffect(()=>{const task=pdfjs.getDocument({url:`${path}?file=1`});let active=true;task.promise.then(d=>{if(active)setDoc(d)}).catch(()=>{if(active)setError('This resume could not be displayed here. You can still open or download the PDF.')});return()=>{active=false;task.destroy()}},[path]);
  return <main className="resume-viewer"><header className="resume-viewer-header"><a className="resume-viewer-home" href="/"><ArrowLeft size={17}/> Portfolio</a><div className="resume-viewer-title"><strong>Debaditya Hait</strong><span>Resume</span></div><a className="resume-viewer-download" href={`${path}?download=1`}><DownloadSimple size={19} weight="bold"/><span>Download PDF</span></a></header>
    <div className="resume-viewer-toolbar"><span>{doc ? `${doc.numPages} ${doc.numPages===1?'page':'pages'}` : 'Resume'}</span><div className="resume-viewer-zoom" aria-label="Zoom controls"><button onClick={()=>setZoom(z=>Math.max(.75,Math.round((z-.15)*100)/100))} disabled={zoom<=.75} aria-label="Zoom out"><Minus size={17}/></button><span>{Math.round(zoom*100)}%</span><button onClick={()=>setZoom(z=>Math.min(2,Math.round((z+.15)*100)/100))} disabled={zoom>=2} aria-label="Zoom in"><Plus size={17}/></button></div><a href={`${path}?file=1`} target="_blank" rel="noreferrer">Open PDF <ArrowSquareOut size={15}/></a></div>
    <div ref={frame} className="resume-viewer-frame">{!doc&&!error&&<p className="resume-viewer-state" role="status">Loading resume…</p>}{error&&<div className="resume-viewer-state" role="alert"><p>{error}</p><a href={`${path}?download=1`}>Download PDF</a></div>}{doc&&!error&&Array.from({length:doc.numPages},(_,i)=><Page key={i} document={doc} number={i+1} width={width} zoom={zoom} onError={setError}/>)}</div>
    <footer className="resume-viewer-footer"><a href="/resumes">Other resumes</a><span>·</span><a href="/">Explore portfolio</a></footer></main>;
}
