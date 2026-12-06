// Prints of reference clips, made by tools/ref/print.cjs (do not edit by
// hand): levels in third-octave bands (SfxSynth.print.bands) per frame of
// grid ([step s, count] runs), one character a level: code 126 + dB under
// top (dB RMS); split, where the clip's own room begins; check, the
// clip's own levels per window (SfxSynth.print.windows) per band, for tests.
const SfxPrints = {
    m870: {
        src: "clip_shot.wav @0.047 s, 1.4 s",
        grid: [[0.001,100],[0.005,80],[0.02,45]], top: -8, split: 0.35,
        check: [
            [-24.4,-22.1,-19.8,-20,-15,-14.3,-19.7,-23.7,-28.2,-26.2,-26.2,-24.4,-22.6,-18.6,-20.4,-20.2,-21,-24.9,-25.8,-26.2,-26.1,-28.1,-26.9,-27.7,-27.7,-27.5,-28.2,-30.7],
            [-18.1,-18.9,-17.7,-21.3,-13.4,-14.9,-17,-16.2,-19.8,-17.3,-16.5,-19.1,-20.5,-19,-20,-21.9,-22.1,-20.5,-21.2,-25.2,-27.3,-29.6,-29.8,-30,-30.4,-30.4,-31.3,-35.1],
            [-27,-26.4,-26.4,-27,-23.2,-18.5,-17.7,-18.4,-15.3,-17.3,-17.1,-21,-20.8,-18.4,-19.9,-20,-18.9,-20.6,-24.1,-25,-28.7,-32,-33.8,-34.9,-36.4,-38.5,-41.6,-46.8],
            [-44.4,-40.1,-43.6,-43.7,-39.2,-35.9,-32.2,-35.7,-36.3,-41.6,-44.6,-42.1,-37.3,-32.7,-28.9,-29.7,-31.3,-33.7,-38.6,-40.3,-42.1,-46.3,-51,-55.8,-59.1,-63.1,-67.8,-74.3]
        ],
        db: "ovsey~dGM`dbchipkbad`ccYZ^Q[owsey~dHNadcdhcd\\I@>**\"\"\"\"/2pwsey~eHNadabfZSO7-&3UYRFPK[pwtfz~eIN`a^afUQPF>L^ZOTa]e`pwtfz~fIM__\\bhVYYTIY_`Yb_bMcpxtfz~fIL^\\[dl[bcZPb_cUdb`gc" +
            "qxtf{~gHK^\\\\gpbindY\\]ecifhe^qxtg{~gHK_\\\\kuhozvprpgur_pcsqxug{~gILa^]nznr~uz{|jo^jmg`qxug|~hIMd`^p~wpz`oUVLorhpphqyug|~iINfa^r~}iwajjPLjljdk^ryug|~iJOgc]q~|dk`mhodwpnuho" +
            "ryuh}~iKPge[n~uOa^fmoIL[immvryvh}~jLPgf[j}lChpawurpgxhrbryvh}~kNQgfZexbLwpgnWoibloskrzvh}~lPSfg]`rXU~v^ttbpudsmkszvh~~mRVegb[lWbzlQPgaX\\jnN^szvh~~nUZfhhXg^sm_XQkZclYhbj" +
            "szvh~~pX]fhlXcdxlgmfv`l\\qcfeszwh~~q[_fgn[^mtvq{kaij]bokfs{wh~~s^_hgo^\\xxvasdvebcSbljt{wh~~t`_igp`^||icakvRiakihht{wh~~ub^lhqfatv]k`sSRoidccgt{wh~~vdZoitojipZdhqU_m^dkmk" +
            "t|xh~~weXrjxxxioh\\eR_ldslcgft|xh~~xeUul|}}ios\\abfhfdqiphu|xh~~wfTwn|{wcjqMPUhnrm]Zgau|xh~~wfRxoytl]`fAX\\YSSAV\\]eu}yh~~veOxoti_XZ^F]`^gZZ^a_Fu}yi~~ucMwnl^SXa_YV[Z^_VXagj" +
            "v}yi~~scLtleTObnkgad]Wdf[hidv}yi~~pcLqj^LUnwtlmt``^amdkXv~zi~~mbLniYE^w|rfnofjkoinmcv~zj~~kcLmhX?\\s{iigWZ]ggfc_aw~zj~~gcNkgX=ShtSW\\^lBYjg_c[w~zj~~cdPkfZ@N]k>Sofejm^fU_^" +
            "w~{k~~`fQjd[FOUe:^kUUhmccjjbw~{k~~\\fRjb[OXYeNjcZidf[UbZix~{k~~YfRi`ZWbin]kslhfnhj]kdx~{j~~VfRh^Y_csuhhbtT`rngpmhx~{j}~SfRg][h[qpssUap^gbhkn^y~{j}}QeRf[^oTkjwiRPubutjqhg" +
            "y~{j}{OdReYbsPbjoSXa]_ojdrfqy~{j}zMcRdXctR^hf_cpl]vko]edz~zj|xLbRbXbrSaaYh^]LG_dg^kfz~zi|vKaSaX]nShXPicljisfmlhdz~zh|tK`S`XYjVnUXnWpi_h_ijkjz~zg|sK_S_YWh`qXWjV^`gekmi\\s" +
            "{~zf{rK_T`\\YgitcUa[^si`eugvg{~ze{pK_Ta_]hqwqW\\WA\\oqucurr{~yd{oK_UdcagvxvZ[faU\\gfumw]{~yczmL`VgggdvrjMihtm`rpnwes{~xbzlM`XjkmbthZHnkrX=rqXgvj|~xazkNaYmopaocXVigcSYZXuibf" +
            "|~x_zjOa\\qqrckf^god[UYwahnvo|~w^ziQc^sssgjoepzzq__ktcoUs|~w\\zgRdatssmoyln~~pUt`Zjlc:|~w[zfTfduqrov~of|~WTakUX`fa|~wZzeVggtqqly}gYnjcVVgekjag|~wXzeYijtrrivzZV{q|aeflX\\gc" +
            "|~vWzd[kksutjowNR}~gkhmhSkbc{~vVzc^llsxvojwOIligqQkZijda{~uUzb`mkrzwujyZ_mStqkfhnjkV{~uTzbcnkq}wyhxYlsIihY`hmca`{~tSzbenkq~uwcsRemU_H`hhafg_{~tRzbhnjq~rq`nZhr`Vclls`ahS" +
            "z~sQzakmjs~olfnk|uMOk^KXbcbYz}sQzanlgt~kiqllscALOcEWX]SUz|sPzapkdu~gezgldYmr^]`jdlj]z{rP{asiaw~de~bthSdr_UdrqiigzzrP{bvg]w~ci~XpgLRYha\\nq_g]zyqO{bxfZw~ekxJf`GIRWQiVQNc^" +
            "zxpO{czdXw{gjr<[P>He_WR\\bVVbzwpO|d|bWxwkfj2RFJ]YjemfkTgbzwoO|f~_Xzqnad/PVcjO`Xck_ngXyvoO|h~]Y|kr]a4]i]hZ_X[Xjhh]yvnO|j~]Z~etZ`Bjlbj`TYrnebZhyunO}k~\\\\~atV`NagmcQQ88Zf[\\d" +
            "xtmO}m~\\\\~^sRbT^ejZdlimmotooxtmO}o~[[|]qQb`ihh^]ioq\\igjexslO}q~[Zy^oRgmsrvthrmhkr`lhwrlN}s~ZXv_mVmuww~ynzupgjdjiwqlN}t~YWs_k\\krmjp[JaYRUUmfmwpkM}u}WWo_kcfnf`eQYVqndlkmg" +
            "wpkM}v{VWl_lkfgljptsmbmiXcehwokM}xyUXi_mtmaw|~{qkqqkhsliwnkL}xwTYfamxrZuxtqIXLck`^T\\wnkL}yvS[cclvtUqslh]lJIW^medvmkK}ytR^`flpuXpmtoWhack\\bhfvmkJ}yrR`^jmhuYrhy|cfpapddha" +
            "vlkJ}ypRb]opcs`sq~yX\\^[k^jfcvlkI}ynTe\\ttbpgipp`DloU]oocgukkI}ylUi\\ywdrlsk`T\\bTmcdTpfukkH}xjWl\\|zfwm}ebRpb``eZj[XtjkH}xgYn]}{eyow^gn^ik_kfdeftjkH|xf]q[{{_wolRp{a[TUVieaN" +
            "sjkG|wd`rYyz[xohTdvMP[ilck`[sjlG{vbdtWvw\\xoh_Y^0PdLd`ZdXrilGzv`iuVts^vl]maRJmgb_ViccrilFzu_mvWsp^sjXxra^jfYhag_FpimGws]xu]wtermjrribjdkfa^`WnioHrp\\~tj|yWhno\\Tliec[`_]c^" +
            "jjqJlm^~qn|hfwxM\\cjpch^igedWfjrKhkf}ix}cuugGjfd_eea^`ha^bktKeinx^~yKauumbajdk]fbe_bZ^luKdhtuW{lXnjmykcicg`egffec[muLdhzv[u]axs_YbnojpgdigfcVWlvOdm}xfqUjz~]pspobediadj`[" +
            "UkvScr{zojWpapV\\rimkfj[`dddZSkuYduwzg]fiu\\jsrgefkd[gbd\\XRiu`fwvvY`xwuvupjbmgm]fdd`b^Rgtgiwyr_t{qgtfjplngjl_igdc_Sfqmmt}rm~vjuqrnxcdfcega[cc\\Tfnqqt|pn}jztmepnocjndTbcg]^" +
            "Ugjrtwvouwptsxp{wngm`fifdcdbVifqu{qs{x}m|yZ`rtrlliejffa^Ykcntznsx|~_nWjtiRiokf`Xicec\\majpumlyz{RZ[xsso]lifhga_c]^n`dllplurtLtvqi[]nsiaghk_d[ao`_ieussqlTg|fkrv_iT^g_^fd[" +
            "do_Yfeyrvxxqii`kutnrpbfh`d[Zeo_Tbhypwwsnrvxxmqj^a]eeg`c[fm^Q^lssqwxe`k^h~obkZfhfbgZZhk]O\\nhxiqwlhoybh^bghghg`__Vhi[N]m\\yej{~nxhduoqpi[cjha_ShfYO^iVwis~{JwYlzigq]`ej]g\\U" +
            "hcWO^fXwxs{oJnwk]^`eicfhc^\\Qh`UP^c]y~~wj]|hhpscp]_acYaTSg\\SR^daz~qkgoqbovkZf`g`f\\^[MgYQT_giy~bgxqliT]Zpg`db\\^ZWNgUPV`msq~dn|yjefslllibZc_]XRfRPVat}d~`ossmrfm]]f\\iXZ[^ZF" +
            "eOOS^w~\\zYlbl~{szytl]afdaX\\TdMOQZx|UuJ_cxzdwbxnekeV[^^YLcKPQXxxMsNPUo}yfuw_ekbRbVWVDaKRQYzsKnaP^oVdclN]kh_a[`WUM_LUR\\{kSfwhacRiqgsVcb\\L_XYSJ\\OXQ]}dcfxa^mlwxwzhsia_c[VYL" +
            "[TZNZ}boaq]VgikYyuis\\`m_ieQCZX\\KT}drfzkdmumv_`Nphe`f]]NOZ\\_IM|enj{knoqhajtelcg]]b\\MKZ`aIH{gnqnhhhnmdwpkl]a[]V^QMZcbFD{mw{lh^Lsiurrmum_d]bTNIYfcB@ypw~viYZjpnzrfmc`_X]XRD" +
            "Ygd><voi|uVXaWx{pbbpicfb^SSAYid<9pjWqhFJRXeuutpugfWU_WJ9Xjf<6kbLgeSV`l}qyt^jh[_RUZIKYjg?3f]LmrgXgSigmsSjid^ZYUPJ[jhD3bZZxmWaswhvtjmf[abXbWRI]jhJ7`\\i~cQXl~dr|qrridi_``PM" +
            "`jgP>abn}dOGi{Uqxplti`be^cSPdjeWHfjgr_>6[~m\\phe_id^[SSKEgka^TnsbfVA0NhxdtichdSQRVWKGkl]a^uygZMOQfrxnviZ_``]SPQSAmlYbawzjSFX]u^fqeki]c^[SZNK9onW`^sveONemfmlfw]mma`VPTUF6" +
            "pmT`Yno\\TaYlKtlfebah_^^RVOL9pnR_Tki]ffWbZvn`om`g[^\\WYTE5onO]PkfhxlQW[fekqe_ib_VOROJ:nmMYNkgryc:FKcufge_ge^aQOLL6lmKVNjnskV/YLVrgomdaecZURRG<jlHSPfulZH=ncRnirggifY\\SSNFH" +
            "ikFPTcx^QM_lqsd`qndg_c[[NTLKfkDOVcySWcfRqpyttp]dfbWTVVLMdiCRYfzPcf`Lgh^wmqUYm]UUQDFBbi@U\\hzVePWCdnsncpfb]YWTURFC_i?W^gvV]FSRRarguYbcdXWJSEH:[i@Y_cpS[X\\^QftegdiXdbVORQEB" +
            "WiAZ__iQbhO\\Ulgqnajd_XWOPMC?SiC[^ZdNkaVf[eqo^iWegXVFRJG?NiC[^U`LtdclfbpaisQXY_TQTQJ;IhDZ]Q\\RvbVl[rklsd\\^_]`DJII8EgE[]OZXpPSmUgqliaedeYXNTKH;AgF\\[Q\\TkJIbQ_rgsV[ccbOSMLF9" +
            "=fH^XXeRiJS[\\otri`eg_]XRTPIE:eK`V\\l[gThTU\\pgqpWMac^YXIQH7dNbU_nd_ZmVSkq\\smhbdWNRURKE4cQbVclgXWeCGey[Zici[WVDMJJ>2cT`WikmZ`\\YZ^oenmJcdPNMNMA>0bW\\Vnnn[bYhm_ocjl_eZ[WGQN;9" +
            "._[WPji^IPZSbnrifi^bcVOOIC=3/W[VZURlafMP`brtgjSd`SRJJ=5%1OV^lXUTSYAL`imhpeZe_TUPSHBD4KYOd_k[WIGNhonjhc\\[_UOEG2+\"5McJ[]jXhKEGe_oeifZ]YTIA@1#\"CLi\\b[XH]8BJUdlifcU_[QOB=,\"\"" +
            "VIe]n[ZSSJGRUihndc]`[LHJEFMHVJ]@`WOJ_OCNOejmWVMXQSE:5\"\"\"JJU/JT[^MMBGXcl`d`WYWNE?/\"\"\"J@S=BTZLH56QX]_fa_W]WNE@4\"\"\"Q8ON>[MVO@:KZ\\iX`aLZRHD>0\"\"\"V;JNNbM\\L;?QXcjdaVPSPH?8,\"\"\"" +
            "V@E?M]NNGEBHP[a\\]aNXTMIBC9@9PC><IXYVXA<COXh][aOSQE=12'+\"FE>FN_XRK>IIW_eX_RMVLFC64,\"\";LILYfFS17AHUZ][V]SQQEBC>AM9>TSRMbN^=*ADHddRWWMOOI=98C?<FZ[YH\\FN)+>JHO^Q\\XPNMC95-09-" +
            "DPXM<KU^3/@KNV_SWYONPD9716;,6DPA<LBL=Q4:N^Z\\VQOIIJ=849B:1@J<=]BBI9?BZYZ[UOOKK?2.,44'>CGIDU6U?,AGXYa`KLFGE>7/:9>3NKA[DUFRU313@_YOWWCDEC99;6=0ZN>YKNNNJ%CE<[]X[S=<@6,&'5/%" +
            "[E;EUHE<I:=@VTZX]I:G?2(\"\"\"\"\"V;:1M>MJR@A7IWW\\SI:HCE?MMN8:L::9EQRQ:+5@NRXPTABD:1\"\"\"\"*\"DA7L>[UD%.9=@MZXQKCB=:37:><7BM8J>K?#/44CWTW[OMF@96$\"-*0'FV6BHIBQI4*@TMWXLBC:@9447<>8" +
            "JY1AXWSR-.2AQTQMOS:77.%'(01'GW4:LOG<,&?F<OWLNO3:>3)68=A8AP.&>A28<AI=FLQLRM633\"\"&&*2&5I\"\"95\"5E5/;=QINQG3<=70-6=7&&B\"15766=%3DCATLLI751#-9?8ID\"<\"J:9E42#\"4NDKLME310&$\"\"$\"\"" +
            "\"9)M5:7E6)\")ILJL>H4/(&-..49-193>9O89,\",1';LHJ9,-/,)./67.B??8BO10-\"/@BFCL>80)&)))($%\"OA47=<\"=>\"$>?6AI842*,/++-.1*R;\"+/2\"=/$/1:@ADE(%&$#()),1)M-\"\"*<2>:-\"5B.?>?0(\")%((*03+" +
            "F\"\"#1E*\",\"\"\"4;GB;5+(\")+%-22)>\"\"694\"\"8\"\"\"01?;8#\"\"\"\"\"\"\"\"\"\"9\"\"6:&\"&)\"\"\"\"3\"\"\"\"\"\"\"\"\"\"\"\"\"\""
    },
    m700: {
        src: "clip_shot.wav @0.023 s, 2 s",
        grid: [[0.001,100],[0.005,80],[0.02,75]], top: -16, split: 0.11,
        check: [
            [-39.7,-37.9,-38,-34.8,-31,-30.7,-29.4,-30.7,-32.1,-27.1,-24.6,-23.9,-21.5,-22.4,-20.9,-25,-25,-25.5,-25.2,-23.8,-26.4,-27.9,-29.6,-29.1,-32.1,-34.8,-36.9,-42.7],
            [-39.3,-39.7,-45,-44.5,-40.6,-39.6,-37,-31,-27.2,-24.1,-22.7,-23.2,-27.3,-28,-33.9,-39.4,-38.2,-35.3,-33.7,-34.5,-34.4,-37.3,-38.7,-40.7,-45.2,-49.3,-53.5,-62.4],
            [-56.9,-55.7,-56,-51.4,-43.7,-37.4,-36.7,-31.8,-29.4,-30,-28,-31.9,-38,-43.3,-44.5,-43.5,-39.3,-35.1,-34.1,-36.8,-40.1,-43.7,-45.9,-49.2,-53.9,-59.7,-66,-77.5],
            [-66.6,-61.8,-60.7,-59.2,-54.1,-51,-48.3,-45.1,-44.4,-46.2,-49.7,-52.7,-51.6,-49.8,-47.5,-43,-38.2,-36,-39.2,-43.1,-46.9,-51.1,-55,-61.2,-69.1,-77.4,-83.9,-83.2]
        ],
        db: "stnpxzymgojspedXY^VUcV`TVZVPstnqxzznhplurhh]_f_VN]RQVXY@ttoqy{zoiqmvtjkbgqojZYafQVQSttoqy{{ojroxwnpcgwpgWYfhQXQXtuory{{pjspzzrvhi|atoqsqjbkftuorz||pktq|~y}os~qw{zynmnnk" +
            "uuorz||pitq|~|~uvzk~\\`cqsoxeuuprz||pgrnz}v~{tkYssx|elXZ`uuprz||ocqju{n~xcegdsx`hrbq^uvprz||n^pgn{m~kSnwtxd\\yqmhcuvprz||kWpdgypwg`m}~~vf`jnsSuvprz|{jPpcbvrmjygi~boanxigf" +
            "uvprz{zhJoc`suii~mbqJfcxompkuvorzzyfDnc`r{rj{y]vvsvjekfiuvoryyxc@nbav~~umuawkrrxootouuoqxxvb<mccx~~{buuxszsrysj\\uuoqwwt`9mefvy~xkxnb^pvsbkkfuuopvus]7mijrq}wzkdldxo}ihts" +
            "uunovsq\\6lnonlot~gs}rrun^qoavunnuqo[6kqunljn~w~jzpksrciivumntomZ7jszssrlz~xhslpidtnivulmsmlY9kt|y|{qiwvvtzwxjwejvullrkjY=lvy{~~tsuv|fshujhg\\vukkqihYAmxry~~nts|zY^^vpkjj" +
            "vujjpggYEo|myy~cltx~hzoreqmevtjioefYHp~l{r~Z]sr~ua\\ko^eivtignddYJp~m~q~VTjhlusuplflkvtifmbcYKo~l}s~\\hj{nkyaegoZRuthel`aYLn~lyu~qx{wrnkmpoWm_utgdk_`ZNl|nwp~wx}dxxjprt^a_" +
            "utfck]_ZPhzsyi~jnyotkmjpbfe`useaj\\^ZTeux~f~Ygs}uxlvrhjc`usd`i[\\[Xcpz~hwPgh~r~cqgkgefusc_gZ[[]bkz~jnEfm~pjhiv_iiJtsb]fYZ\\baiy~ihCqkgwpknklj\\cusb\\eXY\\gaiv~e`Kyh\\t~vlfoiZZ" +
            "ura[dWW]lbjs~^VNsjlkj^ilg^Y[tr`YdVV]pdlqzXNOhhylmijtgag\\tq`XcVU]thnosYQ^_\\phjgfj\\ZaWtq_WaUT]vlpmo`_gdgpog_pmZd`Ztq^V`TT]yprlnknmhs{ueglcnba]tp]U_TS^ztukruxkh|gehgbujhbd" +
            "sp\\S^SR_{xwnw{y\\[wf|ufopdh``sp[R]SQa||{t{wuZ\\wisaxttbckcrpZQ\\SPb|~~y}px\\VyblwlqyKfc[qoYP[SPcz~~||px^Uxgs[pgJRff[qoXOYSPdx~~{uusUdzmujronrYZ`qoWNXSQet}~zj{kJfhs||sfbjgbS" +
            "pnWMWTQfqy~y_~\\Il[fUfk]jeR^\\pmVLVTRhmu~yX~ROxfnje[gfe\\`SpmUKVTSijq~xT}SOqnxwgspt]gP\\plTJUTUjgl~wV~]M]srlsr``pQdRpkSITTUldh|v]}eGFaoojRop`hZVojRHSTWmbextczgC@Vhdiolc]e`R" +
            "ojQGSTXn`dssfvdISgriqwlpgiaXniPERTXo_cnphsg[_qoqxpvrO_fWniODRTXp^djnmrse`ykw{fgfa^^XmiMCQTYq_efntu{h`mhheYokmcdSmhMBQTYq`fcp|zyflekulmkn[h^[lhLAPSXqahat~|k]rfwevWXj8I_J" +
            "kgJ@PSXpckbv~yYZnixWlho[\\a`GkfI?PTWpemew~vOXu^rjnkal]bZJjfH>OTWpgpiy|rT]t]jvYiNYbZ]UjeG=OTWojrnyxo`[p[OgsejdUePMjdF<OTVolvsytnl`jaRQvad_^UZKicD;OTVonyxxont\\[dofijrkeZRY" +
            "ibC:OTUop||xmpsRQk{bWdjmOPWOibB9OTUoq~~wmqlQ]qget^aa^bIMhaA8OTTor~~vnpdLftab`JdUZ_UTha@7OTSor~~tql^Jekidfihe\\]PTg`?6OSSnr~~uveTGhnorla`gXO^Ag`>6OSRmp~~wz^KPotodQl\\dg`GV" +
            "f_=5OSRkn~~zz[GTkj[^TghW^Y\\If_<4OTSjl~~|u]CU^WfionZhTbOSe^;4OTSij|~{n\\=M\\QjgoS]WN[UFd]:3OUTijy~zgV9HX`qmTS_bhSWQd]93PVThjv~wcP<E]d__igcbbRRKc\\82PVTgku~vbN;?ddW[j`fbdXT:" +
            "b[72PWUflt{vcQ;CdRaS^X`jQRXQbZ71PXTenuxwdN>HbOokaieiPYQObZ61PYScpvuxbGHM`aoUMfVPcVVGaY51PZS`qwsz_ENKabgdqh]G`ZWBaY40PZR^ryp{\\INP^Y[hlniR[UWT`Y40P[R[s{o}[NVWcaP^med_UXZH" +
            "`X30P\\RXs~n~[VXR`iciZbgb]SYD_X2/P]QUr~o~\\]RQgikrbc_eXZVQ_X1/P^PSp~q~^eQVhaRfe^]YZ[ZD^W1/P_OQn~s~cnVT[UX@]pOb`UR>^V0/PaNOk~u|ipSBU^gPfPQh[_RN]V0/PbMNg~vymjF3XgsddJNZbBUA" +
            "\\U/.OcMMc~uvla?.Kfj[rhPgcPSF\\U/.OdML_zsuiY9,5WZQdfVGZBS=[T..OeMK[wptdU71;\\\\f\\U\\[hBN?ZT..OfMJYsmtaYB<OnkqmhS`LOYHZS-.NgMJWpjucdSO_de[mecc][UAYS-.NhMJUnhwgm[VfThim[P`cX?L" +
            "YS-.NiMITmgzllNIbN[o\\`f`_PTAXS,.NiMISkh}lbDBZ]gdgcWUTHULXR,.NjNJSki~hVCM`jiZq]hK[OUOWR,.NkOKTil~aTG[lhkjaUi]V]XFUQ,.NlTQZdtzTV:bZepldid]\\SNKRO+/Nm_aga}_Bb]^dhrkndbg`\\UR" +
            "ON+0Kiilsg}HAhRbaObfe\\\\`XRW<LL+0GamkslmIKlJTdfcolU]b\\UTFIJ*/CXpjplfY[\\P^\\cnc\\h[_\\XSJEI+/?Pqnuh|wa\\c[_UmhiX_`\\WNJBG+.:Lnt~fpuJZL\\`mnlpdlXZWTL?E,-7Dds~f^sWaaYdkgbk]c_[PS=" +
            "<C,-6=UdvkjxaVGNVsqdf^`[YVQC9B-/89NWioppiH;NHpVcdfb^[KU>6@.2<:L]aw}zfA?LTcgoV_bYYXR>3?/4><Jmly}zUCFRii\\ddec``TSE0>/4@9Dr{x{heIBHjZnef\\abTTQE-=04B8<jzh}^lH?EURVofUfY\\SQF" +
            "+<15F::dpi~bSKIOgiqjp]Xe[YQE(;15H=;alq~_[KKdNgcbMeW\\\\QQ=&:15KD=dhj}_C77ONYge`Y^ZYQND$916JKAhb\\rH8B@TYWdkYSX^SRK6#818JPBk_Zk=6?J[_l^_]^aWTRKA\"70<IUDi`^jGEYO_Valaa^[\\XNM;" +
            "\"70AHZLgdnsIFZZTeji_c[X]XSK;\"60FJ[YebpsKOY\\a`bUja^bUVLK:\"60KLZeifeoghPQSgnn_bd`_ZNN6\"61LLYnrl]up]<NUf`hhf^^UWLI8\"62LFVpwqetfH:Nh\\dm]`ccVVLE9\"74M?MmrftedTWj\\Xin\\a\\]\\YL@7" +
            "\"96O=CehTvYbUbWcdjlife\\YOKG6\";9Q=>\\]LvZlM\\\\Nhjfn`a\\[VIG1\"==R@>TYJribZ[_FYclafbJVTJF-\"?ASABQ^\\geZn]EOin^nWO^YRFG6\"ADSADRgs_iZJTXgjmlakUY[KJA5\"BGUAHThuQ\\JCZAPahmlhP\\WVJE6" +
            "\"CHVAPZfjIKYMVNSebpaeWX]M>?6\"CIT>U_ibRJhJXVAhehWWaWXUCA0\"BHR;S`m\\IVl?KEGKfs\\]O\\XKJ>2\"BGO:L]nUCck1;6FVhn[TZZZMC>5\"BFL;GYoYJh`\"-JGae[k_Y]TJMC6\"BFI>DTrgMVK/GHJmhc[hfMZQ@@=" +
            "\"CFFADRnlYQEV_]Ndtlsfle\\YN>4$DFEEHTemoYDC?XXY^iiLQ^ZUJF1*FGEHOZekpP?BMPd`hkhdbe]TMA3/HHFLV_ljq`CG_a[^kfi``_VXP>24JIFN\\_sqyY6DeqVkosmaYY[RNC79LJGO_[nvqF1RPbcYro\\ed`]PQF3" +
            "=MKHPb^du^L4_jcngfine[a]ROD3ANKHRff`tV_LTh^mmgfhjOe]RP;2COLITileyfnU\\ceanmuh^gc\\PRM;EPMIUmrkyl\\BYHGjTqtXTY]W[HF(EOLITowook_]ZWTacffmba`[RPI9HPLISptpnuqcfifYfqtgj^caVWN2" +
            "IQNKSqrrusrJecMY`kbfa]^YROE+HQNOSprv}lf;KaMXcmpk_TcZQG8'IPMUWnkt~ieJSUGNjtgg^[_ZZD>(KQIX\\l]ntbe=;[XJ[cljhRaZHH:4KSF[bkQce^eEJ\\NQnhod_X]^PA<,LSDZgjLX^hg_k]^PihehR`^UNC7)" +
            "KUCWkhJUWrrj]<bTamecZWbTLE9\"JVBSncI\\QtoLFCJN[nk`f`Z\\J>1(IVCMn_JhVjcGGX\\VRol^Za]RK?3$FWFIl]OsgcfIWO[UW_keh_`]Q<82EUIFi]YzvogFSIJ\\Zkn`_`bLD<1&DTLFhae}wp_NFG[Zkrgh`\\bQN:-\"" +
            "CPNFiek|joaL:AcZonmigc_ZE60#CMNFifitcja0O^_]_skoUW`[G6,\"DJNEgebc`ZW?S]b\\ek`lYc_ZB50$FHMCfcZPXUe[\\VPY]rjhU_\\YF<+(IHLAd_TCSRmcNETWjmih_^\\TB9)\"LHM?dYS@W_lHJ=HR]lifX^\\UG7(\"" +
            "NKN<eRUFch^>FW]Mblk^`b_XM6*'QNO:eMZPok_<BLbQks[a`]]I=.&\"SRR:dI`[siR)B>\\Zeme]^]\\RF6(#SVV<eBbcp^>8ZSS\\glYi_T_YA-\"\"SXZ@e<]ejRPYZ[S`]micTaSRB+%\"RY]Cd:T`bQg[[aePbska_^\\V@-\"\"" +
            "PY^Ec?M]W]iRKaaLUbg]g[UP>+\"\"MX]FaHN_T`eOIHOYlsokLW[ND,\"\"JW[G^QTg`[bG[ZWerrkc\\dVK<*\"\"FUWGYVXmhX\\CXV_[reerec[H9&\"\"CTSIUZSon^[@FFY]iul`YR^KA2\"\"?SPLQ\\Hlq^aBK`RVsnZejcZTF,#\"" +
            "9LPROeJUfLdES_bUdsogea_T?,$\"4?XWCe`cOSVO_Zd`qz^dfa]U?,$\"0@VSD\\coXXIX]agZnqnig`XH7)$\".GLH@JEOPg`[d_d[aq`eeWPG3#\"\")L?A?R>EUO[]`]TsyprdggbVE1&\"$L8FU[Oak``hea^]gqqibYUN>,\"%" +
            "'G:RXSRmriYd`a[orpkhi[ZN<*$(8EBVX=>UOeVRbS[ajmeaaXP?0\"\",IPQRP?LV\\JVNXFL]hpjg\\LLB-\"\"*J\\YFIAPdkc\\@KYZ``jlQPVN<+\"\"5=\\M=FSAQ[aYLCHKYjqU[WQO<(\"\"60V<8C`Q]XbZP\\^Waegaa^RI7%\"\"5" +
            ",N722T^UaeRLV`[[eg^^[SI9'#%1-D79:JcLS`TLRYZWcj\\`WOA4%\"\"<,@<NSEFMMI?MSXb\\lf`^ZLB5'\"#8'@ERSOG`bZ__WY[cj]``]J=.\"\"\";,@QTZOQh\\edTYT[ecqZWWQ>)\"\"\">6;TLZPLcdeSIHURdegc`VJ8-\"\"#C" +
            "47SICZKN\\XTY^O^ddaaV[N?3\"\",B10T]EMPId[XZUO\\[`d`TQJ?+\"\"+@81O[FIZHJ_HNDQRZg`YZUGA.\"\"1A;<JL8@SRRPBFVWTRca\\TTA7(\"\"2<DEL?=FW]WWUATUV_bX\\TRG6&\"'4@CKPANPRZVDOP:`YW^a[OQJ6)\"%3@" +
            "JSTLGJ[MIKOWSMNWa\\`NOA3%\"&4=ITTP<BKT\\XBO\\G\\^_][RQB5*\")4=@MICITPQUNCLWSbag^bSUC4'\"'0=9K>BKYXZZY\\RQ`Ncd^bZP;-'\"\"23=SCEWLKTK/HPKP`U_^`TJ;/$\"\"0BCZODTKRX<G\\YZbca^d_SN:.%\"\",8" +
            "@[Q<JR[QPWQTRTYd]\\^QQ</\"\"\".==[MCVVRY\\WC;[[[VZY^QO:0\"\"&1=:XKIbYNWRTEHTca\\eX\\ZN>.#\"\"098PD@ZC=PPZOWQWUb_cVUJ>0\"\"\".B<DG;T?VIRNPWS\\]^b`cXK>/\"\"\"-9E6NCQBW[K[FVJU[YW^ZTM<0#\"\".<" +
            "N3PNP=P^GCPJZ`]a_]_UM>4&\"&2@VBTRP>JAXXRPMT^Y`_UWL@/\"\"'3<XKPIGRXGZSSPD^adc_]WI@5$\"\"-CUJPORRW^XUHJR\\ZV]Z[U?:+\"\"\"3;WDUOSNNV]O\\KUO`U\\bYXK6,\"\"\"/=\\CSEPVBQ?TEZ]R[`W\\VQHA2\"\"'2A" +
            "[?CGGZQTQPOHAXWW^bTPJ>2\"\"*/@Q<9DXPN\\NXSXY_VT\\[TVK=4%&.5>BBC@WKX^J\\PWSP\\X_[XQF80*&.1A?NPEPGGO`NCSZ[aWZ`TSL>3$\"+2??VS@PK3<]U@HQUU[Y\\^MG:/$\"/2>5YO>\\VNJSJCSK^^X^YXTH=/$#,5A" +
            "\"RL:RNWX[UFUJbZ[Z`VTH=0'#*1?\"ED@FXQJb_GYYZO\\Y^YTE8*$\")6@\"8AFN[U<OOMU]\\V\\^[YNB4*\"\"+1:\".CRPRHZIX[XY[[_ZWXIDA1&&+6:\"0DVGNNYY]VPRW`WY^\\K=1\"\"\")49\"2LVMDUBDRPSPVUb[NSOI8+\"\"03<" +
            ")1GKSGPPL^CMK]\\ZSZ[KA2'\"\"+3=A6>CUS[WA>DI]KQ_YZVB@1#\"\"%0=N?ADZ]O:XUILU`SWX]YI@0\"\"\"#28SIJ?QO'BVMWP[^Q]W^UJC2%\"\"&1:PQT=U;<P]SSTL_WWZ\\YJ@4%\"\"(4=>VW8TEQVWORSSY\\QZYXM;-\"\"\"(4;" +
            "(UT?MVBWWRJTR\\ZYW]VMC0$\"\"'3;\"SQ?RMUJJL]GO]R\\QYTQ;-\"\"\"+48\"LOEF9][SZJQ\\aUYWZSI5(\"\"%,4:\"JGQ@QD>\\PUTUPT[\\]KL2$\"\"\"+49\"LAHKYCDETVHX]]\\STWJ6(\"\"#178\"O?BJONYWUTM\\YWVTZPG1'\"\"-218" +
            ".ODHCVWVZUIS[Y[SJPSI6)\"\"31599QPJLOWRLNVLKaWXYULG5%\"\".0399OWKV^L\\NWO[TXRWUWLA3)\"\"/6697GT;CKELJYW:OO]UUTG>.(\"\"0337=@J*9J\\N5IRSJ\\LVOQR?1#\"$/348HD?/;VCEMWWS\\ZV[GKN>/&\"\"2148" +
            "LI8<0Q?S\\PKKF^YSUUE;/%\"\"0339EJ7G*H?7\\C;LYPSNTFB7%\"\"\"./.5:H<T7390/\"H73HID=D4)\"\"\"\"\"\"&*"
    }
};
